/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewHeldPress } from "../interfaces/i-web-view-held-press.js";
import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import type { IWebViewPressTarget } from "../interfaces/i-web-view-press-target.js";
import type { IWebViewSentInput } from "../interfaces/i-web-view-sent-input.js";
import { WebViewHeldMouse } from "./web-view-held-mouse.js";
import { WebViewPoint } from "./web-view-point.js";
import { WebViewRelayedPress } from "./web-view-relayed-press.js";

export class WebViewSending implements IWebViewSentInput {
  private readonly heldBefore: readonly unknown[];
  private readonly report: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  private isTold: boolean = false;

  public readonly source: WebViewRelayedPress | WebViewHeldMouse;
  public readonly event: IWebViewMouseEvent;
  public readonly hasPlace: boolean;

  public constructor(source: WebViewRelayedPress | WebViewHeldMouse, event: IWebViewMouseEvent, heldBefore: readonly unknown[], hasPlace: boolean) {
    this.source = source;
    this.event = event;
    this.heldBefore = heldBefore;
    this.hasPlace = hasPlace;
  }

  public get view(): IWebViewPressTarget {
    return this.source.view;
  }

  public get press(): IWebViewHeldPress {
    return this.source instanceof WebViewRelayedPress ? this.source.press : this.source;
  }

  public get isReported(): boolean {
    return this.isTold;
  }

  public get reported(): Promise<void> {
    return this.report.promise;
  }

  public drop(): void {
    this.source.drop();
  }

  public isReportedAt(input: IWebViewPointerEvent): boolean {
    return !this.hasPlace || this.source.isReportedAt(input) || new WebViewPoint(this.event.x, this.event.y).isAt(input);
  }

  public takes(input: IWebViewPointerEvent): boolean {
    this.isTold = true;
    this.report.resolve();
    return this.source.takes(input);
  }

  public findReport(entries: readonly unknown[]): WebViewHeldMouse | null {
    const reports = this.isTold ? [] : entries.filter(t => t instanceof WebViewHeldMouse);
    return reports.find(t => t.view === this.view && t.isLike(this.event) && !this.heldBefore.includes(t)) ?? null;
  }
}
