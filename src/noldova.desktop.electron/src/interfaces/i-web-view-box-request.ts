/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewBoxKind } from "../enums/web-view-box-kind.js";

export interface IWebViewBoxRequest {
  readonly kind: WebViewBoxKind;
  readonly text: string;
  readonly preset: string;
  readonly origin: string | null;
  readonly isMainFrame: boolean;
}
