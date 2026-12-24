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
import { Resources } from "../resources.js";

export class WebViewSentMouse {
  private readonly type: IWebViewMouseEvent["type"];
  private readonly button: string;
  private readonly source: IWebViewSentInput | null;

  public readonly isAgents: boolean;

  public constructor(type: IWebViewMouseEvent["type"], button: string, source: IWebViewSentInput | null, isAgents: boolean) {
    this.type = type;
    this.button = button;
    this.source = source;
    this.isAgents = isAgents;
  }

  public get hasPlace(): boolean {
    return this.source?.hasPlace === true;
  }

  public is(input: IWebViewPointerEvent): boolean {
    return this.isOf(input.type, input.button) && (Object.isNull(this.source) || this.source.isReportedAt(input));
  }

  public isLike(sent: WebViewSentMouse): boolean {
    return this.isOf(sent.type, sent.button);
  }

  public drop(): void {
    this.source?.drop();
  }

  public takes(input: IWebViewPointerEvent): boolean {
    return Object.isNull(this.source) || this.source.takes(input);
  }

  private isOf(type: string, button: string | undefined): boolean {
    return this.type === type && (type === Resources.mouseMoveType || Object.isUndefined(button) || this.button === button);
  }
}
