/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewAction } from "@noldova/desktop.protocol";

export interface IHistoryPress {
  readonly action: WebViewAction;
  readonly x: number;
  readonly y: number;
}
