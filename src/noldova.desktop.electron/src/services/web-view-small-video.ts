/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";

import { WebViewVideoNote } from "../enums/web-view-video-note.js";
import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { IWebViewFrameWorld } from "../interfaces/i-web-view-frame-world.js";
import { Resources } from "../resources.js";
import { WebViewFrameRoom } from "./web-view-frame-room.js";
import { WebViewHiddenVideo } from "./web-view-hidden-video.js";
import type { WebViewSmallWindow } from "./web-view-small-window.js";

export class WebViewSmallVideo {
  private readonly view: string;
  private readonly window: WebViewSmallWindow;
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly isAgents: () => boolean;
  private readonly tell: (isOpen: boolean, isAskedBack: boolean) => void;
  private readonly log: (text: string) => void;
  private readonly room: WebViewFrameRoom = new WebViewFrameRoom();
  private readonly holders: Map<string, string> = new Map();
  private leaving: AbortController | null = null;
  private left: string | null = null;
  private leftSession: string = String.empty;
  private hearsPause: boolean = false;

  public constructor(
    view: string,
    window: WebViewSmallWindow,
    waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>,
    isAgents: () => boolean,
    tell: (isOpen: boolean, isAskedBack: boolean) => void,
    log: (text: string) => void) {
    this.view = view;
    this.window = window;
    this.waitAsync = waitAsync;
    this.isAgents = isAgents;
    this.tell = tell;
    this.log = log;
  }

  public get isOut(): boolean {
    return this.holders.size > 0 || !Object.isNull(this.leaving);
  }

  public static hearAsync(guest: IWebViewContents, session?: string): Promise<unknown> {
    return guest.debugger.sendCommand(Resources.addBindingMethod, Resources.videoBindingParams, session);
  }

  public receive(guest: IWebViewContents, method: string, params: unknown, session: string): boolean {
    switch (method) {
      case Resources.bindingCalledEvent:
        return this.takeCall(guest, JsonReader.fromValue(params), session);
      case Resources.frameNavigatedEvent:
        this.showFrame(guest, JsonReader.fromValue(params), session);
        break;
      case Resources.documentOpenedEvent:
        this.watchAgain(guest, JsonReader.fromValue(params), session);
        break;
      case Resources.frameDetachedEvent:
        this.change(() => this.room.leave(JsonReader.fromValue(params).readString(Resources.frameIdField), session));
        break;
      case Resources.detachedFromTargetEvent:
        this.endSession(JsonReader.fromValue(params).readString(Resources.sessionIdField));
        break;
    }
    return false;
  }

  public reset(): void {
    this.room.reset();
    for (const holder of [...this.holders.keys()])
      this.leave(holder);
    this.settle(false);
  }

  private takeCall(guest: IWebViewContents, call: JsonReader, session: string): boolean {
    if (call.readString(Resources.nameField) !== Resources.videoBinding)
      return false;
    this.note(guest, call.readString(Resources.payloadField), call.readNumber(Resources.executionContextIdField), session);
    return true;
  }

  private note(guest: IWebViewContents, note: string, context: number, session: string): void {
    const holder = WebViewSmallVideo.nameHolder(session, context);
    switch (note) {
      case WebViewVideoNote.Asked:
        this.window.take(this.view);
        break;
      case WebViewVideoNote.Hidden:
        this.hear(WebViewHiddenVideo.followAsync(guest, context, WebViewSmallVideo.toSession(session)));
        break;
      case WebViewVideoNote.Entered:
        this.enter(holder, session);
        break;
      case WebViewVideoNote.PlaysOn:
      case WebViewVideoNote.Unknown:
        this.startLeave(holder, session, note === WebViewVideoNote.PlaysOn);
        break;
      case WebViewVideoNote.Stays:
        this.leave(holder);
        break;
      case WebViewVideoNote.Paused:
        if (this.hearsPause && this.left === holder)
          this.settle(false);
        break;
    }
  }

  private showFrame(guest: IWebViewContents, params: JsonReader, session: string): void {
    const frame = WebViewSmallVideo.readFrame(params);
    const id = frame[Resources.idField];
    const parent = frame[Resources.parentIdField];
    if (!Object.isString(id))
      return;
    if (!Object.isString(parent))
      this.endSession(session);
    this.hear(this.change(() => this.showAsync(guest, id, Object.isString(parent) ? parent : null, session)));
  }

  private watchAgain(guest: IWebViewContents, params: JsonReader, session: string): void {
    const frame = WebViewSmallVideo.readFrame(params);
    const id = frame[Resources.idField];
    const parent = frame[Resources.parentIdField];
    if (!Object.isString(id))
      return;
    const known = this.room.worlds.find(t => t.id === id && t.session === session)?.context ?? null;
    this.hear(this.watchAsync(guest, session, Object.isNull(known) ? this.showAsync(guest, id, Object.isString(parent) ? parent : null, session) : Promise.resolve(known)));
  }

  private async watchAsync(guest: IWebViewContents, session: string, world: Promise<number>): Promise<void> {
    await guest.debugger.sendCommand(Resources.evaluateMethod, {
      [Resources.expressionField]: Resources.videoWatchAgainScript,
      [Resources.contextIdField]: await world,
      [Resources.silentField]: true
    }, WebViewSmallVideo.toSession(session));
  }

  private async showAsync(guest: IWebViewContents, id: string, parent: string | null, session: string): Promise<number> {
    const shown = this.room.show(id, parent, session);
    const own = WebViewSmallVideo.toSession(session);
    const [world] = await Promise.all([
      guest.debugger.sendCommand(Resources.createIsolatedWorldMethod, { [Resources.frameIdField]: id, [Resources.worldNameField]: Resources.printWorld }, own),
      WebViewSmallVideo.hearAsync(guest, own)
    ]);
    this.room.note(shown, world);
    return JsonReader.fromValue(world).readNumber(Resources.executionContextIdField);
  }

  private change<T>(change: () => T): T {
    const before = this.room.worlds;
    const result = change();
    const kept = new Set<IWebViewFrameWorld>(this.room.worlds);
    for (const { session, context } of before.filter(t => !kept.has(t)))
      if (!Object.isNull(context))
        this.end(WebViewSmallVideo.nameHolder(session, context));
    return result;
  }

  private endSession(session: string): void {
    this.room.endSession(session);
    for (const [holder, own] of [...this.holders])
      if (own === session)
        this.leave(holder);
    if (this.leftSession === session)
      this.settle(false);
  }

  private end(holder: string): void {
    this.leave(holder);
    if (this.left === holder)
      this.settle(false);
  }

  private enter(holder: string, session: string): void {
    this.window.take(this.view);
    this.settle(false);
    const isFirst = this.holders.size === 0;
    this.holders.set(holder, session);
    if (isFirst)
      this.tell(true, false);
  }

  private startLeave(holder: string, session: string, hearsPause: boolean): void {
    if (this.isAgents() || this.window.isTakenFrom(this.view)) {
      this.leave(holder);
      return;
    }
    if (!this.holders.delete(holder) || this.holders.size > 0)
      return;
    const limit = new AbortController();
    this.leaving = limit;
    this.left = holder;
    this.leftSession = session;
    this.hearsPause = hearsPause;
    this.window.startLeave(this.view, () => this.settle(false));
    void this.waitAsync(Resources.videoPauseTimeout, limit.signal).then(() => this.settle(true), () => undefined);
  }

  private leave(holder: string): void {
    if (this.holders.delete(holder) && this.holders.size === 0)
      this.tell(false, false);
  }

  private settle(isAskedBack: boolean): void {
    const leaving = this.leaving;
    if (Object.isNull(leaving))
      return;
    this.leaving = null;
    this.left = null;
    this.window.endLeave(this.view);
    leaving.abort();
    this.tell(false, isAskedBack);
  }

  private hear(sent: Promise<unknown>): void {
    void sent.catch((error: unknown) => {
      const reason = String(error);
      if (!Resources.goneVideoErrors.some(t => reason.includes(t)))
        this.log(Resources.formatWebViewVideoNotHeard(this.view, reason));
    });
  }

  private static readFrame(params: JsonReader): JsonObject {
    return params.hasField(Resources.frameField) ? params.readObject(Resources.frameField).toJson() : {};
  }

  private static toSession(session: string): string | undefined {
    return String.isNullOrWhitespace(session) ? undefined : session;
  }

  private static nameHolder(session: string, context: number): string {
    return `${session} ${context}`;
  }
}
