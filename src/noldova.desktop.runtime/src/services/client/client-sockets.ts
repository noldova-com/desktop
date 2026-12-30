/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Socket } from "node:net";

import type { RuntimeClient } from "./runtime-client.js";

export class ClientSockets {
  private static readonly sockets: WeakMap<RuntimeClient, Socket> = new WeakMap();

  public static keep(client: RuntimeClient, socket: Socket): void {
    ClientSockets.sockets.set(client, socket);
  }

  public static find(client: RuntimeClient): Socket | undefined {
    return ClientSockets.sockets.get(client);
  }
}
