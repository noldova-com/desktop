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
  private readonly canGo: (action: WebViewAction) => boolean;
  private readonly show: (action: WebViewAction | null) => void;
  private readonly go: (action: WebViewAction) => void;
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly now: () => number;
  private ending: AbortController | null = null;
  private frameUntil: number = 0;
  private isOpen: boolean = false;
  private isFree: boolean | null = null;
  private sideways: number = 0;
  private down: number = 0;
  private last: number = 0;
  private slowFrom: number = 0;
  private slowSize: number = 0;
  private shown: WebViewAction | null = null;

  public constructor(canGo: (action: WebViewAction) => boolean, show: (action: WebViewAction | null) => void, go: (action: WebViewAction) => void,
    waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, now: () => number) {
    this.canGo = canGo;
    this.show = show;
    this.go = go;
    this.waitAsync = waitAsync;
    this.now = now;
  }

  public static read(method: string, params: unknown): IWebViewSwipeMove | null {
    if (method !== Resources.bindingCalledEvent)
      return null;
    const call = JsonReader.fromValue(params);
    if (call.readString(Resources.nameField) !== Resources.historyBinding)
      return null;
    const report = JsonReader.parse(call.readString(Resources.payloadField));
    return report.hasField(Resources.sidewaysField) ? {
      sideways: report.readNumber(Resources.sidewaysField),
      down: report.readNumber(Resources.downField),
      at: report.readNumber(Resources.atField),
      isFree: report.readBoolean(Resources.isFreeField),
      isNew: report.readBoolean(Resources.isNewField)
    } : null;
  }

  public beginInPage(isAllowed: boolean): void {
    if (this.isInFrame)
      return;
    if (Object.isNull(this.ending))
      this.begin(isAllowed);
    else
      this.stay();
  }

  public endInPage(): void {
    if (this.isInFrame || !this.isOpen)
      return;
    this.stay();
    const ending = new AbortController();
    this.ending = ending;
    void this.waitAsync(Resources.swipeEndTime, ending.signal).then(() => this.end(), () => undefined);
  }

  public moveInFrame(move: IWebViewSwipeMove, isAllowed: boolean): void {
    this.frameUntil = this.now() + Resources.swipeFrameTime;
    if (move.isNew)
      this.begin(isAllowed);
    this.move(move);
  }

  private get isInFrame(): boolean {
    return this.now() < this.frameUntil;
  }

  private begin(isAllowed: boolean): void {
    this.stop();
    this.isOpen = isAllowed;
    this.isFree = null;
    this.sideways = 0;
    this.down = 0;
    this.last = 0;
  }

  public move(move: IWebViewSwipeMove): void {
    if (!this.isOpen)
      return;
    this.isFree ??= move.isFree;
    if (!this.isFree || !move.isFree) {
      this.stop();
      return;
    }
    this.sideways += move.sideways;
    this.down += move.down;
    if (Math.abs(this.down) > Resources.swipeDrift && Math.abs(this.down) * 2 > Math.abs(this.sideways)) {
      this.stop();
      return;
    }
    this.noteSpeed(move);
    this.tell(this.findAction());
    if (!Object.isNull(this.shown) && move.at - this.slowFrom >= Resources.swipeSlowTime && Math.abs(move.sideways) < this.slowSize)
      this.end();
  }

  private end(): void {
    const action = this.shown;
    this.stop();
    if (!Object.isNull(action))
      this.go(action);
  }

  public stop(): void {
    this.stay();
    this.isOpen = false;
    this.tell(null);
  }

  private stay(): void {
    this.ending?.abort();
    this.ending = null;
  }

  private findAction(): WebViewAction | null {
    if (Math.abs(this.sideways) < Resources.swipeDistance)
      return null;
    const action = this.sideways < 0 ? WebViewAction.Back : WebViewAction.Forward;
    return this.canGo(action) ? action : null;
  }

  private noteSpeed(move: IWebViewSwipeMove): void {
    const isSlower = move.sideways * this.last > 0 && Math.abs(move.sideways) <= Math.abs(this.last);
    this.last = move.sideways;
    if (isSlower)
      return;
    this.slowFrom = move.at;
    this.slowSize = Math.abs(move.sideways);
  }

  private tell(action: WebViewAction | null): void {
    if (action === this.shown)
      return;
    this.shown = action;
    this.show(action);
  }
}
