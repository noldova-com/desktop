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

import { ScrollPhase } from "../enums/scroll-phase.js";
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
  private landing: AbortController | null = null;
  private phase: ScrollPhase | null = null;
  private isFresh: boolean = false;
  private isRefused: boolean = false;
  private begunAt: number = -Infinity;
  private isLifted: boolean = false;
  private isReturning: boolean = false;
  private steppedAt: number = -Infinity;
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
    const isUnderWay = this.phase === ScrollPhase.Begin || this.phase === ScrollPhase.Coast;
    const isNew = isUnderWay ? this.isFresh : Object.isNull(this.ending);
    this.isPageScrolling = true;
    this.begunAt = this.now();
    this.isRefused = !isNew;
    if (isNew)
      this.start();
    else
      this.stay();
    this.isFresh = false;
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

  public notePhase(phase: ScrollPhase): void {
    if (phase === ScrollPhase.Cancel && this.phase !== ScrollPhase.Begin)
      return;
    this.phase = phase;
    if (phase === ScrollPhase.Begin) {
      this.arrive();
      this.stay();
      this.isFresh = this.now() - this.begunAt >= Resources.swipeBeginTime;
      if (this.isRefused && !this.isFresh)
        this.start();
    }
    if (phase === ScrollPhase.Cancel)
      this.stop();
    if (phase !== ScrollPhase.Lift && phase !== ScrollPhase.Coast)
      return;
    this.isLifted = true;
    this.finish();
    this.land();
  }

  public leavePage(): void {
    if (!this.isOpen || this.isAsking || this.now() - this.steppedAt >= Resources.swipeStepTime) {
      this.stop();
      return;
    }
    this.steppedAt = -Infinity;
    this.tell(this.findAction());
  }

  public move(move: IWebViewSwipeMove, keepsAsync: (since: number) => Promise<boolean>): void {
    if (!this.isOpen)
      return;
    const isAwaited = this.isLifted && Object.isNull(this.shown);
    if (this.direction === 0)
      this.aim(move, keepsAsync);
    this.isReturning = move.sideways * this.direction < 0;
    this.sideways += move.sideways;
    this.down += move.down;
    if (!move.isFree || Math.abs(this.down) > Resources.swipeDrift && Math.abs(this.down) * 2 > Math.abs(this.sideways))
      this.stop();
    else
      this.tell(this.findAction());
    if (isAwaited)
      this.arrive();
    else
      this.land();
  }

  public stop(): void {
    this.stay();
    this.landing?.abort();
    this.landing = null;
    this.isOpen = false;
    this.tell(null);
  }

  private start(): void {
    this.stop();
    this.gesture += 1;
    this.isOpen = this.maySwipe();
    this.startedAt = this.now();
    this.isAsking = false;
    this.isLifted = this.phase === ScrollPhase.Coast;
    this.isReturning = false;
    this.direction = 0;
    this.sideways = 0;
    this.down = 0;
  }

  private finish(): void {
    if (!this.isOpen || this.isPageScrolling || this.isWindowScrolling || this.phase === ScrollPhase.Begin)
      return;
    this.stay();
    const ending = new AbortController();
    this.ending = ending;
    void this.waitAsync(Resources.swipeEndTime, ending.signal).then(() => this.end(), () => undefined);
  }

  private land(): void {
    if (!this.isLifted || Object.isNull(this.shown) || !Object.isNull(this.landing))
      return;
    const landing = new AbortController();
    this.landing = landing;
    void this.waitAsync(Resources.swipeLiftTime, landing.signal).then(() => {
      this.landing = null;
      this.arrive();
    }, () => undefined);
  }

  private arrive(): void {
    if (this.isLifted && !this.isReturning && !Object.isNull(this.shown))
      this.end();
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
      this.land();
    });
  }

  private end(): void {
    const action = this.shown;
    this.stop();
    if (Object.isNull(action))
      return;
    this.steppedAt = this.now();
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
