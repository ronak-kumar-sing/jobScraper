/** API behaviour. Browsers and sources are fakes, so nothing is launched or fetched. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { BrowserContext } from "playwright";
import { createApp } from "../src/app";
import { SourceHttpError, StructuralDriftError } from "../src/core/resilience";
import { SearchQuery, SourceAdapter } from "../src/core/types";
import { serve, tempDir } from "./helpers";

function fakeSource(fetchJobs: (query?: SearchQuery) => Promise<never[]>): SourceAdapter {
  return { name: "fake", baseUrl: "", selectorStrategies: [], fetchJobs: (_page, q) => fetchJobs(q) };
}

async function start(sources: Record<string, SourceAdapter>) {
  const browsers = { opened: 0, closed: 0 };
  const app = createApp({
    sources,
    pace: async () => {},
    retryDelayMs: 1,
    sessionDir: tempDir(),
    openContext: async () => {
      browsers.opened++;
      return {
        newPage: async () => ({}),
        storageState: async () => ({}),
        browser: () => ({ close: async () => void browsers.closed++ }),
      } as unknown as BrowserContext;
    },
  });
  const server = await serve(app);
  const get = async (route: string) => {
    const res = await fetch(server.url + route);
    return { status: res.status, body: (await res.json()) as any };
  };
  return { ...server, get, browsers };
}

const ok = () => fakeSource(async () => []);
const failing = (err: Error) =>
  fakeSource(async () => {
    throw err;
  });

test("a repeated query parameter does not crash the server", async (t) => {
  const api = await start({ a: ok() });
  t.after(api.close);

  assert.equal((await api.get("/api/jobs?source=x&source=y")).status, 400);
  assert.equal((await api.get("/health")).status, 200);

  const res = await api.get("/api/jobs?source=a&q=first&q=second");
  assert.equal(res.body.meta.query.keyword, "first");
});

test("rejects a source name inherited from Object.prototype", async (t) => {
  const api = await start({ a: ok() });
  t.after(api.close);

  assert.equal((await api.get("/api/jobs?source=constructor")).status, 400);
  assert.equal(api.browsers.opened, 0);
});

test("validates and caps limit", async (t) => {
  const seen: (number | undefined)[] = [];
  const api = await start({
    a: fakeSource(async (query) => {
      seen.push(query?.limit);
      return [];
    }),
  });
  t.after(api.close);

  for (const bad of ["abc", "0", "-1", "1.5"]) {
    assert.equal((await api.get(`/api/jobs?source=a&limit=${bad}`)).status, 400, bad);
  }
  await api.get("/api/jobs?source=a");
  await api.get("/api/jobs?source=a&limit=500");
  assert.deepEqual(seen, [20, 25]);
});

test("closes the browser after every attempt, including failed ones", async (t) => {
  const api = await start({ a: failing(new Error("boom")) });
  t.after(api.close);

  const res = await api.get("/api/jobs?source=a");
  assert.equal(res.body.meta.sources[0].status, "failed");
  assert.deepEqual(api.browsers, { opened: 3, closed: 3 });
});

test("retries passing faults only", async (t) => {
  const cases: [string, Error, number, string][] = [
    ["rate limited", new SourceHttpError("x", 429), 1, "failed"],
    ["LinkedIn block", new SourceHttpError("x", 999), 1, "failed"],
    ["changed page", new StructuralDriftError("drift"), 1, "structural_drift"],
    ["server error", new SourceHttpError("x", 503), 3, "failed"],
  ];
  for (const [name, error, attempts, status] of cases) {
    const api = await start({ a: failing(error) });
    const res = await api.get("/api/jobs?source=a");
    await api.close();
    assert.equal(api.browsers.opened, attempts, name);
    assert.equal(res.body.meta.sources[0].status, status, name);
  }
});

test("a failing source does not pause the others", async (t) => {
  const api = await start({ a: failing(new SourceHttpError("a", 429)), b: ok() });
  t.after(api.close);

  for (let i = 0; i < 3; i++) await api.get("/api/jobs?source=a");

  assert.equal((await api.get("/api/jobs?source=a")).body.meta.sources[0].status, "circuit_open");
  assert.equal((await api.get("/api/jobs?source=b")).body.meta.sources[0].status, "ok");

  const telemetry = (await api.get("/api/telemetry")).body;
  assert.equal(telemetry.circuitBreakers.a.isOpen, true);
  assert.equal(telemetry.circuitBreakers.b.isOpen, false);
  assert.equal(telemetry.circuitBreaker.isOpen, true);
});

test("unknown API routes return a JSON 404", async (t) => {
  const api = await start({ a: ok() });
  t.after(api.close);

  const res = await api.get("/api/nope");
  assert.equal(res.status, 404);
  assert.equal(res.body.error, "Not found");
});
