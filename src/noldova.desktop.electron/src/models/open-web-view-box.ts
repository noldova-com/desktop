/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewBox } from "./web-view-box.js";

export class OpenWebViewBox {
  public readonly box: WebViewBox;
  public readonly origin: string | null;
  public readonly answer: (isAccepted: boolean, text: string) => void;
  public readonly confirmed: AbortController = new AbortController();
  public isShown: boolean = false;

  public constructor(box: WebViewBox, origin: string | null, answer: (isAccepted: boolean, text: string) => void) {
    this.box = box;
    this.origin = origin;
    this.answer = answer;
  }
}
