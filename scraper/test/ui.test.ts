/**
 * Dashboard behaviour in a real browser. The API is faked with request
 * interception. Build first: npm run build && npm run build:demo (in frontend/).
 */
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { after, before, describe, test } from "node:test";
import express from "express";
import { Browser, chromium, Page } from "playwright";
import { serve } from "./helpers";

const frontend = path.join(__dirname, "../../frontend");
const DIST = process.env.UI_DIST ?? path.join(frontend, "dist");
const DEMO_DIST = path.join(frontend, "dist-demo");

const job = {
  title: "Backend Engineer",
  company: "Nimbus Systems",
  location: "Bengaluru",
  sourceUrl: "https://example.test/1",
  source: "Mock-Target",
  scrapedAt: "2026-01-01T00:00:00.000Z",
};

const telemetry = {
  circuitBreaker: { isOpen: false, failureCount: 0, cooldownRemainingMs: 0 },
  circuitBreakers: {},
  identityPool: { total: 5, available: 5, identities: [] },
  lastScrape: null,
  sources: ["linkedin", "naukri", "mock"],
};

const failed = {
  jobs: [],
  meta: {
    sources: [
      { source: "mock", status: "failed", error: "net::ERR_CONNECTION_REFUSED\nCall log: ..." },
    ],
  },
};
const succeeded = { jobs: [job], meta: { sources: [{ source: "mock", status: "ok" }] } };

let browser: Browser;
before(async () => {
  browser = await chromium.launch();
});
after(async () => {
  await browser.close();
});

/** Opens a built dashboard. Anything off localhost (web fonts) is blocked. */
async function open(dist: string, jobsResponse: object, width = 1280) {
  const server = await serve(express().use(express.static(dist)));
  const context = await browser.newContext({
    viewport: { width, height: 900 },
    colorScheme: "light",
  });
  const apiCalls: string[] = [];
  await context.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname !== "127.0.0.1") return route.abort();
    if (!url.pathname.startsWith("/api/")) return route.continue();
    apiCalls.push(url.pathname + url.search);
    return route.fulfill({ json: url.pathname === "/api/jobs" ? jobsResponse : telemetry });
  });
  const page = await context.newPage();
  page.setDefaultTimeout(10_000);
  await page.goto(server.url);
  return {
    page,
    apiCalls,
    close: async () => {
      await context.close();
      await server.close();
    },
  };
}

const search = (page: Page) => page.getByRole("button", { name: "Scrape Now" }).click();
const themeClass = (page: Page) => page.evaluate(() => document.documentElement.className);

describe("dashboard", { skip: !fs.existsSync(DIST) && "frontend/dist is not built" }, () => {
  test("shows why a search failed", async (t) => {
    const ui = await open(DIST, failed);
    t.after(ui.close);

    await search(ui.page);
    const alert = await ui.page.getByRole("alert").innerText();
    assert.match(alert, /mock.*ERR_CONNECTION_REFUSED/i);
    assert.doesNotMatch(alert, /Call log/);
  });

  test("the drift simulator reports a failed request as failed", async (t) => {
    const ui = await open(DIST, failed);
    t.after(ui.close);

    await ui.page.getByRole("tab", { name: /Drift/ }).click();
    await ui.page.getByRole("button", { name: /Fire 3/ }).click();
    await ui.page.getByText(/Request #3/).waitFor();
    const log = await ui.page.getByRole("tabpanel").innerText();
    assert.match(log, /Request #3: failed/);
    assert.doesNotMatch(log, /completed successfully|Status 200 OK/);
  });

  test("names the source that was searched, not the one now selected", async (t) => {
    const ui = await open(DIST, succeeded);
    t.after(ui.close);

    await ui.page.getByRole("button", { name: /Sandbox/ }).click();
    await search(ui.page);
    await ui.page.getByText("jobs fetched across").waitFor();
    await ui.page.getByRole("button", { name: /LinkedIn Guest/ }).click();
    const summary = await ui.page.getByText("jobs fetched across").innerText();
    assert.match(summary, /across\s+MOCK/);
  });

  test("remembers the theme after a reload", async (t) => {
    const ui = await open(DIST, succeeded);
    t.after(ui.close);

    await ui.page.getByRole("button", { name: "Toggle theme" }).waitFor();
    const before = await themeClass(ui.page);
    await ui.page.getByRole("button", { name: "Toggle theme" }).click();
    const chosen = await themeClass(ui.page);
    assert.notEqual(chosen, before, "one click should change the theme");
    await ui.page.reload();
    await ui.page.getByRole("button", { name: "Toggle theme" }).waitFor();
    assert.equal(await themeClass(ui.page), chosen);
  });

  test("keeps every tab on screen at phone width", async (t) => {
    const ui = await open(DIST, succeeded, 390);
    t.after(ui.close);

    await ui.page.getByRole("tab").first().waitFor();
    const list = (await ui.page.getByRole("tablist").boundingBox())!;
    for (const tab of await ui.page.getByRole("tab").all()) {
      const name = await tab.innerText();
      const box = (await tab.boundingBox())!;
      assert.ok(box.x >= 0 && box.x + box.width <= 390, `${name} is off screen`);
      assert.ok(box.y + box.height <= list.y + list.height + 1, `${name} spills out of the tab bar`);
      await tab.click({ trial: true, timeout: 2000 }); // fails if something covers it
    }
  });
});

describe(
  "sample-data demo",
  { skip: !fs.existsSync(DEMO_DIST) && "frontend/dist-demo is not built" },
  () => {
    test("says it is a demo and never calls the API", async (t) => {
      const ui = await open(DEMO_DIST, failed);
      t.after(ui.close);

      await ui.page.getByText("Demo with sample data").waitFor();
      await search(ui.page);
      await ui.page.getByRole("heading", { name: "Backend Engineer (Node.js)" }).waitFor();
      assert.deepEqual(ui.apiCalls, []);
      assert.ok(await ui.page.getByRole("button", { name: /LinkedIn Guest/ }).isDisabled());
    });
  }
);
