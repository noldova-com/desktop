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

export class FailingConnectorFixture implements ITerminalHostConnector {
  private readonly failure: Error;

  public constructor(failure: Error) {
    this.failure = failure;
  }

  public connectAsync(_listener: IRuntimeClientListener): Promise<RuntimeClient> {
    return Promise.reject(this.failure);
  }

  public findAsync(_listener: IRuntimeClientListener): Promise<RuntimeClient | null> {
    return Promise.reject(this.failure);
  }

  public readProcessIdAsync(): Promise<number | null> {
    return Promise.resolve(null);
  }

  public hasOtherHostsAsync(): Promise<boolean> {
    return Promise.resolve(false);
  }
}
