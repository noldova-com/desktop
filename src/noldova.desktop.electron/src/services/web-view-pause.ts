/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { Resources } from "../resources.js";

export class WebViewPause {
  private readonly view: string;
  private readonly noteStop: () => void;
  private readonly log: (text: string) => void;
  private readonly frames: Set<string> = new Set();
  private readonly stopped: Set<string> = new Set();
  private isWatched: boolean = false;
  private turn: Promise<void> = Promise.resolve();
  private waiting: number = 0;

  public constructor(view: string, noteStop: () => void, log: (text: string) => void) {
    this.view = view;
    this.noteStop = noteStop;
    this.log = log;
  }

  public get isStopped(): boolean {
    return this.stopped.size > 0;
  }

  public get asksFirst(): boolean {
    return this.isWatched || this.waiting > 0;
  }

  public async askAsync(guest: IWebViewContents): Promise<void> {
    const asked = [undefined, ...this.frames].map(t => WebViewPause.askTargetAsync(guest, t));
    this.turn = Promise.all([this.turn, ...asked]).then(() => undefined);
    this.waiting += 1;
    await this.turn;
    this.waiting -= 1;
  }

  public watch(guest: IWebViewContents | null, isWatched: boolean): void {
    this.isWatched = isWatched;
    this.stopped.clear();
    if (Object.isNull(guest) || guest.isDestroyed() || !guest.debugger.isAttached())
      return;
    for (const session of [undefined, ...this.frames])
      void this.changeAsync(guest, session);
  }

  public start(guest: IWebViewContents): void {
    if (this.isWatched)
      void this.changeAsync(guest);
  }

  public reset(): void {
    this.frames.clear();
    this.stopped.clear();
    this.turn = Promise.resolve();
  }

  public receive(guest: IWebViewContents, method: string, params: unknown, session: string): void {
    if (method === Resources.attachedToTargetEvent)
      this.startFrame(guest, JsonReader.fromValue(params));
    else if (method === Resources.detachedFromTargetEvent)
      this.endFrame(JsonReader.fromValue(params).readString(Resources.sessionIdField));
    else if (method === Resources.debuggerResumedEvent || method === Resources.frameNavigatedEvent && WebViewPause.isOwnFrame(JsonReader.fromValue(params)))
      this.stopped.delete(session);
    else if (method === Resources.debuggerPausedEvent && this.isWatched) {
      this.stopped.add(session);
      this.noteStop();
    }
  }

  private startFrame(guest: IWebViewContents, params: JsonReader): void {
    if (!params.hasField(Resources.targetInfoField) || params.readObject(Resources.targetInfoField).readString(Resources.typeField) !== Resources.frameTarget)
      return;
    const session = params.readString(Resources.sessionIdField);
    this.frames.add(session);
    if (this.isWatched)
      setImmediate(() => void this.changeAsync(guest, session));
  }

  private endFrame(session: string): void {
    this.frames.delete(session);
    this.stopped.delete(session);
  }

  private async changeAsync(guest: IWebViewContents, session?: string): Promise<void> {
    try {
      if (!this.isWatched) {
        await guest.debugger.sendCommand(Resources.debuggerDisableMethod, {}, session);
        return;
      }
      await Promise.all([
        guest.debugger.sendCommand(Resources.debuggerEnableMethod, {}, session),
        guest.debugger.sendCommand(Resources.setBreakpointsActiveMethod, { [Resources.activeField]: false }, session)
      ]);
    }
    catch (error) {
      if (!Resources.goneFrameErrors.some(t => String(error).includes(t)))
        this.log(Resources.formatWebViewPauseNotWatched(this.view, String(error)));
    }
  }

  private static async askTargetAsync(guest: IWebViewContents, session?: string): Promise<void> {
    try {
      await guest.debugger.sendCommand(Resources.evaluateMethod, { [Resources.expressionField]: Resources.pauseQuestion, [Resources.silentField]: true }, session);
    }
    catch {
      return;
    }
  }

  private static isOwnFrame(params: JsonReader): boolean {
    return !params.hasField(Resources.frameField) || !params.readObject(Resources.frameField).hasField(Resources.parentIdField);
  }
}
