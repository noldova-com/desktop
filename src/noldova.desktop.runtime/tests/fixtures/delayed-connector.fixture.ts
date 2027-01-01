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

export class DelayedConnectorFixture implements ITerminalHostConnector {
  private readonly connector: ITerminalHostConnector;
  private readonly connecting: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  private readonly released: PromiseWithResolvers<void> = Promise.withResolvers<void>();

  public constructor(connector: ITerminalHostConnector) {
    this.connector = connector;
  }

  public get asked(): Promise<void> {
    return this.connecting.promise;
  }

  public release(): void {
    this.released.resolve();
  }

  public async connectAsync(listener: IRuntimeClientListener): Promise<RuntimeClient> {
    this.connecting.resolve();
    await this.released.promise;
    return this.connector.connectAsync(listener);
  }

  public findAsync(listener: IRuntimeClientListener): Promise<RuntimeClient | null> {
    return this.connector.findAsync(listener);
  }

  public readProcessIdAsync(): Promise<number | null> {
    return this.connector.readProcessIdAsync();
  }

  public hasOtherHostsAsync(): Promise<boolean> {
    return this.connector.hasOtherHostsAsync?.() ?? Promise.resolve(true);
  }
}
