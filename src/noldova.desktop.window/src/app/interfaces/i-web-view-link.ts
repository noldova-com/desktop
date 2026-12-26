/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewPoint } from "./i-web-view-point.js";

export interface IWebViewLink {
  readonly address: string;
  readonly pointer: IWebViewPoint | null;
}
