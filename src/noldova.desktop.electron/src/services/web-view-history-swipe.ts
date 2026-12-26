/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { WebViewAction } from "@noldova/desktop.protocol";

import type { IWebViewSwipeMove } from "../interfaces/i-web-view-swipe-move.js";
import { Resources } from "../resources.js";

export class WebViewHistorySwipe {
  private readonly maySwipe: () => boolean;
  private readonly canGo: (action: WebViewAction) => boolean;
  private readonly show: (action: WebViewAction | null) => void;
  private readonly go: (action: WebViewAction) => void;
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly now: () => number;
  private ending: AbortController | null = null;
  private gesture: number = 0;
  private startedAt: number = 0;
  private isOpen: boolean = false;
  private isPageScrolling: boolean = false;
  private isWindowScrolling: boolean = false;
  private isAsking: boolean = false;
  private direction: number = 0;
  private sideways: number = 0;
  private down: number = 0;
  private shown: WebViewAction | null = null;

  public constructor(maySwipe: () => boolean, canGo: (action: WebViewAction) => boolean, show: (action: WebViewAction | null) => void,
    go: (action: WebViewAction) => void, waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, now: () => number) {
    this.maySwipe = maySwipe;
    this.canGo = canGo;
    this.show = show;
    this.go = go;
    this.waitAsync = waitAsync;
    this.now = now;
  }

  public static read(method: string, params: unknown, session: string): IWebViewSwipeMove | null {
    if (method !== Resources.bindingCalledEvent)
      return null;
    const call = JsonReader.fromValue(params);
    if (call.readString(Resources.nameField) !== Resources.historyBinding)
      return null;
    const report = JsonReader.parse(call.readString(Resources.payloadField));
    return report.hasField(Resources.sidewaysField) ? {
      sideways: report.readNumber(Resources.sidewaysField),
      down: report.readNumber(Resources.downField),
      isFree: report.readBoolean(Resources.isFreeField),
      isInner: report.readBoolean(Resources.isInnerField),
      session,
      context: call.readNumber(Resources.executionContextIdField)
    } : null;
  }

  public begin(): void {
    this.isPageScrolling = true;
    if (Object.isNull(this.ending))
      this.start();
    else
      this.stay();
  }

  public beginInWindow(): void {
    this.isWindowScrolling = true;
    this.stay();
  }

  public settle(): void {
    this.isPageScrolling = false;
    this.finish();
  }

  public settleInWindow(): void {
    this.isWindowScrolling = false;
    this.finish();
  }

  public move(move: IWebViewSwipeMove, keepsAsync: (since: number) => Promise<boolean>): void {
    if (!this.isOpen)
      return;
    if (this.direction === 0)
      this.aim(move, keepsAsync);
    this.sideways += move.sideways;
    this.down += move.down;
    if (!move.isFree || Math.abs(this.down) > Resources.swipeDrift && Math.abs(this.down) * 2 > Math.abs(this.sideways))
      this.stop();
    else
      this.tell(this.findAction());
  }

  public stop(): void {
    this.stay();
    this.isOpen = false;
    this.tell(null);
  }

  private start(): void {
    this.stop();
    this.gesture += 1;
    this.isOpen = this.maySwipe();
    this.startedAt = this.now();
    this.isAsking = false;
    this.direction = 0;
    this.sideways = 0;
    this.down = 0;
  }

  private finish(): void {
    if (!this.isOpen || this.isPageScrolling || this.isWindowScrolling)
      return;
    this.stay();
    const ending = new AbortController();
    this.ending = ending;
    void this.waitAsync(Resources.swipeEndTime, ending.signal).then(() => this.end(), () => undefined);
  }

  private aim(move: IWebViewSwipeMove, keepsAsync: (since: number) => Promise<boolean>): void {
    this.direction = Math.sign(move.sideways);
    if (!move.isFree || !move.isInner)
      return;
    const { gesture } = this;
    this.isAsking = true;
    void keepsAsync(this.startedAt).catch(() => true).then(keeps => {
      if (gesture !== this.gesture || !this.isOpen)
        return;
      this.isAsking = false;
      if (keeps)
        this.stop();
      else
        this.tell(this.findAction());
    });
  }

  private end(): void {
    const action = this.shown;
    this.stop();
    if (!Object.isNull(action))
      this.go(action);
  }

  private stay(): void {
    this.ending?.abort();
    this.ending = null;
  }

  private findAction(): WebViewAction | null {
    if (this.isAsking || this.sideways * this.direction < Resources.swipeDistance)
      return null;
    const action = this.direction < 0 ? WebViewAction.Back : WebViewAction.Forward;
    return this.canGo(action) ? action : null;
  }

  private tell(action: WebViewAction | null): void {
    if (action === this.shown)
      return;
    this.shown = action;
    this.show(action);
  }
}
