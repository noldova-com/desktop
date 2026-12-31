/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { WebViewBoxKind } from "../enums/web-view-box-kind.js";
import { WebViewBoxLoad } from "../enums/web-view-box-load.js";
import { WebViewBoxOutcome } from "../enums/web-view-box-outcome.js";
import type { IWebViewBoxRequest } from "../interfaces/i-web-view-box-request.js";
import { OpenWebViewBox } from "../models/open-web-view-box.js";
import { SendAgainRequest } from "../models/send-again-request.js";
import { WebViewBox } from "../models/web-view-box.js";
import { Resources } from "../resources.js";

export class WebViewBoxes {
  private readonly show: (box: WebViewBox) => void;
  private readonly hide: (id: number) => void;
  private readonly noteRefused: (origin: string | null) => void;
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly now: () => number;
  private readonly waiting: Set<() => void> = new Set();
  private open: OpenWebViewBox | null = null;
  private lastId: number = 0;
  private shownCount: number = 0;
  private isSilenced: boolean = false;
  private isPersonsLoad: boolean = false;
  private isLeaving: boolean = false;
  private move: string | null = null;
  private load: WebViewBoxLoad = WebViewBoxLoad.None;
  private isClosed: boolean = false;
  private refusals: number = 0;
  private lastRefusal: number | null = null;

  public constructor(show: (box: WebViewBox) => void, hide: (id: number) => void, noteRefused: (origin: string | null) => void,
    waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, now: () => number) {
    this.show = show;
    this.hide = hide;
    this.noteRefused = noteRefused;
    this.waitAsync = waitAsync;
    this.now = now;
  }

  public get isAway(): boolean {
    return this.isLeaving;
  }

  public get isOpen(): boolean {
    return !Object.isNull(this.open);
  }

  public get mayStillLeave(): boolean {
    return this.load === WebViewBoxLoad.FrameEnded;
  }

  public ask(request: IWebViewBoxRequest, pageOrigin: string | null, isAllowed: boolean, answer: (isAccepted: boolean, text: string) => void): void {
    if (!isAllowed || !WebViewBoxes.isFromPage(request, pageOrigin) || !Object.isNull(this.open) || this.isSilenced || this.isLeaving || this.isClosed)
      return this.refuse(request.origin, answer);
    this.present(request, pageOrigin, this.shownCount > 0, answer);
  }

  public askToSendAgainAsync(pageOrigin: string | null): Promise<boolean> {
    this.end();
    if (this.isClosed)
      return Promise.resolve(false);
    return new Promise(resolve => this.present(new SendAgainRequest(pageOrigin), pageOrigin, false, resolve));
  }

  public receive(id: number, outcome: WebViewBoxOutcome, text: string, stops: boolean): boolean {
    const open = this.open;
    if (Object.isNull(open) || open.box.id !== id)
      return false;
    const isPages = open.box.kind !== WebViewBoxKind.SendAgain;
    if (outcome === WebViewBoxOutcome.Waiting) {
      open.confirmed.abort();
      return true;
    }
    if (outcome === WebViewBoxOutcome.Shown) {
      this.shownCount += open.isShown || !isPages ? 0 : 1;
      open.isShown = true;
      open.confirmed.abort();
      return true;
    }
    if (outcome === WebViewBoxOutcome.Hidden) {
      this.release(open);
      if (isPages)
        this.refuse(open.origin, open.answer);
      else {
        this.noteRefused(open.origin);
        open.answer(false, String.empty);
      }
      return true;
    }
    if (!open.isShown)
      return false;
    this.isSilenced ||= stops && open.box.offersStop;
    this.release(open);
    open.answer(outcome === WebViewBoxOutcome.Accepted, text);
    return true;
  }

  public end(): void {
    for (const settle of [...this.waiting])
      settle();
    const open = this.open;
    if (Object.isNull(open))
      return;
    this.release(open);
    this.hide(open.box.id);
    open.answer(false, String.empty);
  }

  public leave(isPersons: boolean, move: string | null): void {
    this.isLeaving = true;
    this.move = move;
    this.load = WebViewBoxLoad.None;
    this.isPersonsLoad = isPersons;
    this.end();
  }

  public endsAt(url: string): boolean {
    return url === this.move;
  }

  public noteHistoryMove(): void {
    this.load = WebViewBoxLoad.History;
  }

  public noteFrameStart(): void {
    if (this.load === WebViewBoxLoad.History)
      this.load = WebViewBoxLoad.Frame;
  }

  public stay(): void {
    this.isLeaving = false;
    this.move = null;
    this.load = WebViewBoxLoad.None;
    this.isPersonsLoad = false;
  }

  public notePageLoad(isFromLink: boolean): void {
    this.isPersonsLoad = isFromLink;
  }

  public noteStart(): void {
    this.load = WebViewBoxLoad.Page;
  }

  public noteStop(): void {
    const ended = this.load;
    if (ended !== WebViewBoxLoad.Page && ended !== WebViewBoxLoad.Frame)
      return;
    this.stay();
    if (ended === WebViewBoxLoad.Frame)
      this.load = WebViewBoxLoad.FrameEnded;
  }

  public noteDocument(): void {
    if (this.isPersonsLoad) {
      this.isSilenced = false;
      this.shownCount = 0;
    }
    this.lastRefusal = null;
    this.stay();
    this.end();
  }

  public close(): void {
    this.isClosed = true;
    this.end();
  }

  private present(request: IWebViewBoxRequest, pageOrigin: string | null, offersStop: boolean, answer: (isAccepted: boolean, text: string) => void): void {
    this.lastId += 1;
    const open = new OpenWebViewBox(new WebViewBox(this.lastId, request, pageOrigin, offersStop), request.origin, answer);
    this.open = open;
    this.waitAsync(Resources.webViewBoxShownMilliseconds, open.confirmed.signal).then(() => {
      if (this.open === open)
        this.end();
    }, () => undefined);
    this.show(open.box);
  }

  private release(open: OpenWebViewBox): void {
    this.open = null;
    open.confirmed.abort();
  }

  private refuse(origin: string | null, answer: (isAccepted: boolean, text: string) => void): void {
    this.noteRefused(origin);
    const now = this.now();
    const isInRow = !Object.isNull(this.lastRefusal) && now - this.lastRefusal < Resources.webViewBoxRefusalSpanMilliseconds;
    this.refusals = isInRow ? this.refusals + 1 : 1;
    this.lastRefusal = now;
    if (this.refusals < Resources.webViewBoxRefusalLimit || this.isLeaving || this.isClosed)
      return answer(false, String.empty);
    const ended = new AbortController();
    const settle = (): void => {
      if (!this.waiting.delete(settle))
        return;
      ended.abort();
      answer(false, String.empty);
    };
    this.waiting.add(settle);
    this.waitAsync(Resources.webViewBoxRefusalMilliseconds, ended.signal).then(settle, () => undefined);
  }

  private static isFromPage(request: IWebViewBoxRequest, pageOrigin: string | null): boolean {
    return request.isMainFrame || !Object.isNull(request.origin) && request.origin !== Resources.nullOrigin && request.origin === pageOrigin;
  }
}
