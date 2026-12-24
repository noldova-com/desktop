/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewPointerEvent } from "./i-web-view-pointer-event.js";

export interface IWebViewSentInput {
  readonly hasPlace: boolean;

  drop(): void;
  isReportedAt(input: IWebViewPointerEvent): boolean;
  takes(input: IWebViewPointerEvent): boolean;
}
