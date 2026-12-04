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

export class ScriptedConnectorFixture implements ITerminalHostConnector {
  private readonly connect: () => Promise<RuntimeClient>;
  private readonly find: () => Promise<RuntimeClient | null>;

  public constructor(connect: () => Promise<RuntimeClient>, find: () => Promise<RuntimeClient | null>) {
    this.connect = connect;
    this.find = find;
  }

  public connectAsync(_listener: IRuntimeClientListener): Promise<RuntimeClient> {
    return this.connect();
  }

  public findAsync(_listener: IRuntimeClientListener): Promise<RuntimeClient | null> {
    return this.find();
  }

  public readProcessIdAsync(): Promise<number | null> {
    return Promise.resolve(null);
  }
}
