/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { RuntimeClient } from "../services/client/runtime-client.js";
import type { IRuntimeClientListener } from "./i-runtime-client-listener.js";

export interface ITerminalHostConnector {
  connectAsync(listener: IRuntimeClientListener): Promise<RuntimeClient>;

  findAsync(listener: IRuntimeClientListener): Promise<RuntimeClient | null>;

  readProcessIdAsync(): Promise<number | null>;

  hasOtherHostsAsync?(): Promise<boolean>;
}
