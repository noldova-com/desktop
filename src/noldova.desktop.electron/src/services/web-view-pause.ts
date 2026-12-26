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
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly log: (text: string) => void;
  private readonly frames: Set<string> = new Set();
  private readonly stopped: Set<string> = new Set();
  private readonly silent: Set<string> = new Set();
  private readonly questions: Map<() => void, string> = new Map();
  private isWatched: boolean = false;
  private turn: Promise<void> = Promise.resolve();
  private waiting: number = 0;

  public constructor(view: string, noteStop: () => void, waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, log: (text: string) => void) {
    this.view = view;
    this.noteStop = noteStop;
    this.waitAsync = waitAsync;
    this.log = log;
  }

  public get isStopped(): boolean {
    return this.stopped.size > 0;
  }

  public get asksFirst(): boolean {
    return this.isWatched || this.waiting > 0;
  }

  public async askAsync(guest: IWebViewContents): Promise<void> {
    const asked = [String.empty, ...this.frames].filter(t => !this.silent.has(t)).map(t => this.askTargetAsync(guest, t));
    this.turn = Promise.all([this.turn, ...asked]).then(() => undefined);
    this.waiting += 1;
    await this.turn;
    this.waiting -= 1;
  }

  public watch(guest: IWebViewContents | null, isWatched: boolean): void {
    this.isWatched = isWatched;
    this.stopped.clear();
    if (!isWatched)
      this.endQuestions();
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
    this.endQuestions();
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
    this.endQuestions(session);
  }

  private endQuestions(session: string | null = null): void {
    for (const [end, asked] of [...this.questions])
      if (Object.isNull(session) || asked === session)
        end();
    if (Object.isNull(session))
      this.silent.clear();
    else
      this.silent.delete(session);
  }

  private async changeAsync(guest: IWebViewContents, session?: string): Promise<void> {
    try {
      if (!this.isWatched) {
        await guest.debugger.sendCommand(Resources.debuggerDisableMethod, {}, session);
        return;
      }
      await Promise.all([
        guest.debugger.sendCommand(Resources.debuggerEnableMethod, {}, session),
        guest.debugger.sendCommand(Resources.setBreakpointsActiveMethod, { [Resources.activeField]: false }, session),
        guest.debugger.sendCommand(Resources.setBlackboxPatternsMethod, Resources.everyScript, session)
      ]);
    }
    catch (error) {
      if (!Resources.goneFrameErrors.some(t => String(error).includes(t)))
        this.log(Resources.formatWebViewPauseNotWatched(this.view, String(error)));
    }
  }

  private async askTargetAsync(guest: IWebViewContents, session: string): Promise<void> {
    const ended = Promise.withResolvers<void>();
    const limit = new AbortController();
    this.questions.set(ended.resolve, session);
    const answered = WebViewPause.sendQuestionAsync(guest, session).then(() => {
      this.silent.delete(session);
    });
    if (this.frames.has(session))
      this.waitAsync(Resources.pauseQuestionTimeout, limit.signal).then(() => {
        this.silent.add(session);
        ended.resolve();
      }, () => undefined);
    await Promise.race([answered, ended.promise]);
    this.questions.delete(ended.resolve);
    limit.abort();
  }

  private static async sendQuestionAsync(guest: IWebViewContents, session: string): Promise<void> {
    try {
      await guest.debugger.sendCommand(Resources.evaluateMethod, { [Resources.expressionField]: Resources.pauseQuestion, [Resources.silentField]: true },
        session.length === 0 ? undefined : session);
    }
    catch {
      return;
    }
  }

  private static isOwnFrame(params: JsonReader): boolean {
    return !params.hasField(Resources.frameField) || !params.readObject(Resources.frameField).hasField(Resources.parentIdField);
  }
}
