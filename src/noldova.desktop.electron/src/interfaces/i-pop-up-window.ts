/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { MessageBoxOptions, MessageBoxReturnValue } from "electron";

import type { IWebViewContents } from "./i-web-view-contents.js";

export interface IPopUpWindow {
  readonly contents: IWebViewContents;
  readonly openerOrigin: string | null;

  showOrigin(hint?: string): void;
  askAsync(options: MessageBoxOptions): Promise<MessageBoxReturnValue>;
  close(): void;
  isDestroyed(): boolean;
  isFocused(): boolean;
  on(event: "closed" | "focus", listener: () => void): unknown;
}
