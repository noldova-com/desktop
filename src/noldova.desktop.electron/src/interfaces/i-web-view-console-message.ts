/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewConsoleFrame } from "./i-web-view-console-frame.js";

export interface IWebViewConsoleMessage {
  readonly message: string;
  readonly frame: IWebViewConsoleFrame | null;
}
