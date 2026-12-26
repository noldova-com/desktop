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
  private readonly silent: Set<string> = new Set();
  private readonly questions: Map<() => void, string> = new Map();
  private isWatched: boolean = false;
  private isJoined: boolean = false;
  private inputs: number = 0;
  private turn: Promise<void> = Promise.resolve();
  private waiting: number = 0;

  public constructor(view: string, noteStop: () => void, waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, log: (text: string) => void) {
    this.view = view;
    this.noteStop = noteStop;
    this.waitAsync = waitAsync;
    this.log = log;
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
    if (isWatched)
      return this.join(guest);
    this.endQuestions();
    this.part(guest);
  }

  public follow(guest: IWebViewContents | null): void {
    this.inputs += 1;
    if (!this.isJoined)
      this.join(guest);
  }

  public leave(guest: IWebViewContents | null): void {
    this.inputs -= 1;
    if (this.inputs === 0)
      this.part(guest);
  }

  public join(guest: IWebViewContents | null): void {
    if (!this.isWatched || this.inputs === 0)
      return;
    this.isJoined = true;
    this.change(guest);
  }

  public reset(): void {
    this.isJoined = false;
    this.frames.clear();
    this.endQuestions();
  }

  public receive(guest: IWebViewContents, method: string, params: unknown): void {
    if (method === Resources.attachedToTargetEvent)
      this.startFrame(guest, JsonReader.fromValue(params));
    else if (method === Resources.detachedFromTargetEvent)
      this.endFrame(JsonReader.fromValue(params).readString(Resources.sessionIdField));
    else if (method === Resources.debuggerPausedEvent && this.isJoined) {
      this.part(guest);
      this.noteStop();
    }
  }

  private part(guest: IWebViewContents | null): void {
    if (!this.isJoined)
      return;
    this.isJoined = false;
    this.change(guest);
  }

  private change(guest: IWebViewContents | null): void {
    if (Object.isNull(guest) || guest.isDestroyed() || !guest.debugger.isAttached())
      return;
    for (const session of [undefined, ...this.frames])
      void this.changeAsync(guest, session);
  }

  private startFrame(guest: IWebViewContents, params: JsonReader): void {
    if (!params.hasField(Resources.targetInfoField) || params.readObject(Resources.targetInfoField).readString(Resources.typeField) !== Resources.frameTarget)
      return;
    const session = params.readString(Resources.sessionIdField);
    this.frames.add(session);
    if (this.isJoined)
      setImmediate(() => void this.changeAsync(guest, session));
  }

  private endFrame(session: string): void {
    this.frames.delete(session);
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
      if (!this.isJoined) {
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
}
