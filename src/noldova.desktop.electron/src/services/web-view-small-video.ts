/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { WebViewVideoNote } from "../enums/web-view-video-note.js";
import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { Resources } from "../resources.js";

export class WebViewSmallVideo {
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly tell: (isOpen: boolean, isAskedBack: boolean) => void;
  private readonly holders: Map<string, string> = new Map();
  private leaving: AbortController | null = null;
  private left: string | null = null;

  public constructor(waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, tell: (isOpen: boolean, isAskedBack: boolean) => void) {
    this.waitAsync = waitAsync;
    this.tell = tell;
  }

  public static hearAsync(guest: IWebViewContents, session?: string): Promise<unknown> {
    return guest.debugger.sendCommand(Resources.addBindingMethod, Resources.videoBindingParams, session);
  }

  public static hearFrameAsync(guest: IWebViewContents, frame: string, session?: string): Promise<unknown> {
    return Promise.all([
      guest.debugger.sendCommand(Resources.createIsolatedWorldMethod, { [Resources.frameIdField]: frame, [Resources.worldNameField]: Resources.printWorld }, session),
      WebViewSmallVideo.hearAsync(guest, session)
    ]);
  }

  public receive(method: string, params: unknown, session: string): boolean {
    if (method !== Resources.bindingCalledEvent)
      return false;
    const call = JsonReader.fromValue(params);
    if (call.readString(Resources.nameField) !== Resources.videoBinding)
      return false;
    const holder = `${session} ${call.readNumber(Resources.executionContextIdField)}`;
    this.note(call.readString(Resources.payloadField), holder, session);
    return true;
  }

  public endSession(session: string): void {
    for (const [holder, own] of [...this.holders])
      if (own === session)
        this.leave(holder, false);
  }

  public reset(): void {
    for (const holder of [...this.holders.keys()])
      this.leave(holder, false);
    this.settle(false);
  }

  private note(note: string, holder: string, session: string): void {
    switch (note) {
      case WebViewVideoNote.Entered:
        this.enter(holder, session);
        break;
      case WebViewVideoNote.PlaysOn:
        this.leave(holder, null);
        break;
      case WebViewVideoNote.Unknown:
        this.leave(holder, true);
        break;
      case WebViewVideoNote.Stays:
        this.leave(holder, false);
        break;
      case WebViewVideoNote.Paused:
        if (this.left === holder)
          this.settle(false);
        break;
    }
  }

  private enter(holder: string, session: string): void {
    this.settle(false);
    const isFirst = this.holders.size === 0;
    this.holders.set(holder, session);
    if (isFirst)
      this.tell(true, false);
  }

  private leave(holder: string, isAskedBack: boolean | null): void {
    if (!this.holders.delete(holder) || this.holders.size > 0)
      return;
    if (!Object.isNull(isAskedBack)) {
      this.tell(false, isAskedBack);
      return;
    }
    const limit = new AbortController();
    this.leaving = limit;
    this.left = holder;
    void this.waitAsync(Resources.videoPauseTimeout, limit.signal).then(() => this.settle(true), () => undefined);
  }

  private settle(isAskedBack: boolean): void {
    const leaving = this.leaving;
    if (Object.isNull(leaving))
      return;
    this.leaving = null;
    this.left = null;
    leaving.abort();
    this.tell(false, isAskedBack);
  }
}
