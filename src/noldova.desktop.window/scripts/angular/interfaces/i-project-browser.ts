/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IBrowserProvider } from "./i-browser-provider.ts";
import type { IBrowserServerState } from "./i-browser-server-state.ts";

export interface IProjectBrowser {
  readonly provider: IBrowserProvider | undefined;
  readonly state: IBrowserServerState;
}
