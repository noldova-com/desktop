/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir } from "node:fs/promises";
import type { Server } from "node:net";
import path from "node:path";

import "@noldova/context.core";
import { Endpoint } from "@noldova/desktop.runtime";

import { RawServerPortMissingException } from "../exceptions/raw-server-port-missing.exception.js";

export class LocalEndpointFixture {
  private static readonly IS_WINDOWS: boolean = process.platform === "win32";

  public static async listenAsync(server: { listenTcpAsync(): Promise<Endpoint>; listenSocketAsync(socket: string): Promise<Endpoint> }, socket: string): Promise<Endpoint> {
    if (LocalEndpointFixture.IS_WINDOWS)
      return server.listenTcpAsync();
    await mkdir(path.dirname(socket), { recursive: true, mode: 0o700 });
    return server.listenSocketAsync(socket);
  }

  public static async openAsync(server: Server, socket: string): Promise<Endpoint> {
    if (LocalEndpointFixture.IS_WINDOWS)
      await new Promise<void>(resolve => server.listen(0, "127.0.0.1", resolve));
    else {
      await mkdir(path.dirname(socket), { recursive: true, mode: 0o700 });
      await new Promise<void>(resolve => server.listen(socket, resolve));
      return Endpoint.socket(socket);
    }
    const address = server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new RawServerPortMissingException();
    return Endpoint.tcp(address.port);
  }

  public static unanswered(socket: string): string {
    return LocalEndpointFixture.IS_WINDOWS ? "tcp://127.0.0.1:1" : socket;
  }
}
