/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import type { WebViewHeldMouse } from "./web-view-held-mouse.js";

export class WebViewSentMouse {
  private readonly event: IWebViewMouseEvent;
  private readonly held: WebViewHeldMouse | null;

  public constructor(event: IWebViewMouseEvent, held: WebViewHeldMouse | null) {
    this.event = event;
    this.held = held;
  }

  public is(input: IWebViewPointerEvent): boolean {
    return this.event.type === input.type;
  }

  public drop(): void {
    this.held?.drop();
  }

  public takes(input: IWebViewPointerEvent): boolean {
    if (Object.isNull(this.held))
      return true;
    if (!this.held.isWhereItWas(input))
      this.held.drop();
    return !this.held.isDropped;
  }
}
