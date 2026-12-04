/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { once } from "node:events";
import { Agent, type Server, createServer, get } from "node:http";
import { describe, it } from "node:test";

import "@noldova/context.core";

import type { IViteHttpServer } from "../interfaces/i-vite-http-server.ts";
import type { IViteLogger } from "../interfaces/i-vite-logger.ts";
import type { IViteServer } from "../interfaces/i-vite-server.ts";
import type { IViteServerConfig } from "../interfaces/i-vite-server-config.ts";
import { KeptConnections } from "../kept-connections.ts";

class TestLogger implements IViteLogger {
  public readonly warnings: string[] = [];

  public warn(message: string): void {
    this.warnings.push(message);
  }
}

class TestServerConfig implements IViteServerConfig {
  public readonly logger: TestLogger = new TestLogger();
}

class TestViteServer implements IViteServer {
  public readonly httpServer: IViteHttpServer | null;
  public readonly config: TestServerConfig = new TestServerConfig();

  public constructor(httpServer: IViteHttpServer | null) {
    this.httpServer = httpServer;
  }
}

const keepAliveHeaderOfAsync = async (server: Server): Promise<string | undefined> => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const agent = new Agent({ keepAlive: true });
  try {
    const address = server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new Error("The test server is not listening on a port.");
    return await new Promise<string | undefined>((resolve, reject) => {
      get({ host: "127.0.0.1", port: address.port, agent }, response => {
        response.resume();
        response.once("end", () => resolve(response.headersDistinct["keep-alive"]?.join(", ")));
      }).once("error", reject);
    });
  } finally {
    agent.destroy();
    server.closeAllConnections();
    await new Promise<void>(resolve => server.close(() => resolve()));
  }
};

const answering = (): Server => createServer((_request, response) => response.end("ok"));

describe("KeptConnections", () => {
  it("keeps the test server's idle connections for 10 minutes, as it tells the browser, where Node's default is 5 seconds", async () => {
    const plain = await keepAliveHeaderOfAsync(answering());
    const kept = answering();
    new KeptConnections().configureServer(new TestViteServer(kept));

    assert.deepEqual([plain, kept.keepAliveTimeout, await keepAliveHeaderOfAsync(kept)], ["timeout=5", 600_000, "timeout=600"]);
  });

  it("leaves a server alone that has no HTTP server, as Vite's middleware mode has none", () => {
    assert.doesNotThrow(() => new KeptConnections().configureServer(new TestViteServer(null)));
  });
});
