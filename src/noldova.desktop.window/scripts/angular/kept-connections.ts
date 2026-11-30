/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Server } from "node:http";

import type { IViteServer } from "./interfaces/i-vite-server.ts";

export class KeptConnections {
  public static readonly KEEP_ALIVE: number = 600_000;

  private static readonly NAME: string = "noldova-kept-connections";

  public readonly name: string = KeptConnections.NAME;
  public readonly configureServer: (server: IViteServer) => void = server => {
    if (server.httpServer instanceof Server)
      server.httpServer.keepAliveTimeout = KeptConnections.KEEP_ALIVE;
  };
}
