/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewContents } from "./i-web-view-contents.js";

export interface IPopUpWindow {
  readonly contents: IWebViewContents;
  readonly openerOrigin: string | null;

  showOrigin(): void;
  close(): void;
  isDestroyed(): boolean;
  on(event: "closed", listener: () => void): unknown;
}
