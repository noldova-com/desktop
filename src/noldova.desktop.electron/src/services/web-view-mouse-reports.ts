/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import type { IWebViewSentInput } from "../interfaces/i-web-view-sent-input.js";
import { WebViewSentMouse } from "../models/web-view-sent-mouse.js";

export class WebViewMouseReports {
  private sent: readonly WebViewSentMouse[] = [];

  public expect(event: IWebViewMouseEvent, source: IWebViewSentInput | null): WebViewSentMouse {
    return this.add(new WebViewSentMouse(event.type, event.button, source, false));
  }

  public expectAgents(type: IWebViewMouseEvent["type"], button: string): WebViewSentMouse {
    return this.add(new WebViewSentMouse(type, button, null, true));
  }

  public isAgents(input: IWebViewPointerEvent): boolean {
    return this.find(input)?.isAgents === true;
  }

  public match(input: IWebViewPointerEvent): WebViewSentMouse | null {
    const sent = this.find(input);
    if (Object.isUndefined(sent))
      return null;
    if (!sent.isAgents) {
      const later = this.sent.slice(this.sent.indexOf(sent) + 1);
      this.sent = this.sent.filter(t => t !== sent && (t.isAgents || later.includes(t) || t.isLike(sent)));
    }
    return sent;
  }

  public forget(sent: WebViewSentMouse): void {
    this.sent = this.sent.filter(t => t !== sent);
  }

  public drop(): void {
    for (const sent of this.sent)
      sent.drop();
  }

  public clear(): void {
    this.sent = [];
  }

  private find(input: IWebViewPointerEvent): WebViewSentMouse | undefined {
    const all = this.sent.filter(t => t.is(input));
    return all.find(t => t.hasPlace) ?? all[0];
  }

  private add(sent: WebViewSentMouse): WebViewSentMouse {
    this.sent = [...this.sent, sent];
    return sent;
  }
}
