/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IRuntimeClientListener } from "../../src/interfaces/i-runtime-client-listener.js";
import type { ITerminalHostConnector } from "../../src/interfaces/i-terminal-host-connector.js";
import type { RuntimeClient } from "../../src/services/client/runtime-client.js";

export class CapturingConnector implements ITerminalHostConnector {
  private readonly connector: ITerminalHostConnector;
  private readonly clients: RuntimeClient[] = [];

  public constructor(connector: ITerminalHostConnector) {
    this.connector = connector;
  }

  public get latest(): RuntimeClient | null {
    return this.clients.at(-1) ?? null;
  }

  public async connectAsync(listener: IRuntimeClientListener): Promise<RuntimeClient> {
    const client = await this.connector.connectAsync(listener);
    this.clients.push(client);
    return client;
  }

  public async findAsync(listener: IRuntimeClientListener): Promise<RuntimeClient | null> {
    const client = await this.connector.findAsync(listener);
    if (!Object.isNull(client))
      this.clients.push(client);
    return client;
  }

  public readProcessIdAsync(): Promise<number | null> {
    return this.connector.readProcessIdAsync();
  }

  public hasOtherHostsAsync(): Promise<boolean> {
    return this.connector.hasOtherHostsAsync?.() ?? Promise.resolve(true);
  }
}
