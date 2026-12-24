/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import type { IWebViewSentInput } from "../interfaces/i-web-view-sent-input.js";

export class WebViewSentMouse {
  private readonly event: IWebViewMouseEvent;
  private readonly source: IWebViewSentInput | null;

  public constructor(event: IWebViewMouseEvent, source: IWebViewSentInput | null) {
    this.event = event;
    this.source = source;
  }

  public is(input: IWebViewPointerEvent): boolean {
    return this.event.type === input.type;
  }

  public drop(): void {
    this.source?.drop();
  }

  public takes(input: IWebViewPointerEvent): boolean {
    return Object.isNull(this.source) || this.source.takes(input);
  }
}
