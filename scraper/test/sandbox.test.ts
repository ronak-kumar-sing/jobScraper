/** The whole pipeline against the bundled sandbox board, on localhost. */
import assert from "node:assert/strict";
import { ChildProcess, spawn } from "node:child_process";
import { once } from "node:events";
import path from "node:path";
import { after, before, test } from "node:test";
import express from "express";
import { serve, tempDir } from "./helpers";

let sandbox: ChildProcess;
let api: Awaited<ReturnType<typeof serve>>;

before(async () => {
  // Borrow a free port for the sandbox
  const probe = await serve(express());
  const port = new URL(probe.url).port;
  await probe.close();

  sandbox = spawn("node", [path.join(__dirname, "../../mock-target/server.js")], {
    env: { ...process.env, PORT: port },
  });
  await once(sandbox.stdout!, "data");

  // The adapter reads this when imported. The trailing slash is deliberate.
  process.env.MOCK_TARGET_URL = `http://127.0.0.1:${port}/`;
  const { createApp } = require("../src/app") as typeof import("../src/app");
  api = await serve(createApp({ pace: async () => {}, retryDelayMs: 1, sessionDir: tempDir() }));
});

after(async () => {
  sandbox.kill();
  await api.close();
});

const search = async () => (await fetch(`${api.url}/api/jobs?source=mock`)).json() as Promise<any>;

test("passes the sandbox's challenge and returns its jobs", async () => {
  const body = await search();
  assert.equal(body.meta.sources[0].status, "ok", body.meta.sources[0].error);
  assert.equal(body.jobs.length, 6);
  assert.equal(body.jobs[0].company, "Nimbus Systems");
});

test("stays under the sandbox's rate limit for the simulator's 3 searches", async () => {
  for (let i = 0; i < 3; i++) {
    const body = await search();
    assert.equal(body.meta.sources[0].status, "ok", body.meta.sources[0].error);
  }
});

test("reports a failure when the sandbox is down", async () => {
  sandbox.kill();
  await once(sandbox, "exit");
  const body = await search();
  assert.equal(body.meta.sources[0].status, "failed");
});
