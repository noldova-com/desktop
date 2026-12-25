/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewFrame } from "./i-web-view-frame.js";

export interface IWebViewDialog {
  readonly dialogType: string;
  readonly messageText: string;
  readonly defaultPromptText: string;
  readonly frame: IWebViewFrame | null;
}
