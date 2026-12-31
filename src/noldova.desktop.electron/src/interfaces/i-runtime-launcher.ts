/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { StopPolicy } from "@noldova/desktop.protocol";
import type { AttachOptions, IRuntimeClientListener, LeftoverRuntime } from "@noldova/desktop.runtime";

import type { IRuntimeConnection } from "./i-runtime-connection.js";

export interface IRuntimeLauncher {
  attachAsync(clientName: string, listener: IRuntimeClientListener, policy?: StopPolicy, options?: AttachOptions): Promise<IRuntimeConnection>;
  moveAsideAsync(clientName: string, listener: IRuntimeClientListener, policy?: StopPolicy): Promise<IRuntimeConnection>;

  endUnstoppedAsync(signal?: AbortSignal): Promise<boolean>;
  endNowAsync(): Promise<boolean>;
  endLeftoverAsync(leftover: LeftoverRuntime): Promise<boolean>;
}
