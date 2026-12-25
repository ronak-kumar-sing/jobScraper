import { once } from "node:events";
import fs from "node:fs";
import { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { Express } from "express";

export async function serve(app: Express) {
  const server = app.listen(0);
  await once(server, "listening");
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${port}`,
    close: () => new Promise<void>((done) => server.close(() => done())),
  };
}

export const tempDir = () => fs.mkdtempSync(path.join(os.tmpdir(), "sessions-"));
