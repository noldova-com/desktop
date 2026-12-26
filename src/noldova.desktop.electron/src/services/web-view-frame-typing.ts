/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { Resources } from "../resources.js";
import type { WebViewFrameSessions } from "./web-view-frame-sessions.js";
import { WebViewKeyInput } from "./web-view-key-input.js";

export class WebViewFrameTyping {
  private readonly frameSessions: WebViewFrameSessions;
  private readonly isLeaving: () => boolean;
  private readonly sendToPageAsync: (guest: IWebViewContents, method: string, params: JsonObject, noteSent: () => void) => Promise<unknown>;
  private readonly downs: Map<string, string | null> = new Map();
  private page: AbortController = new AbortController();
  private answers: AbortController = new AbortController();
  private leave: AbortController = new AbortController();
  private turn: Promise<void> = Promise.resolve();
  private held: number = 0;

  public constructor(frameSessions: WebViewFrameSessions, isLeaving: () => boolean,
    sendToPageAsync: (guest: IWebViewContents, method: string, params: JsonObject, noteSent: () => void) => Promise<unknown>) {
    this.frameSessions = frameSessions;
    this.isLeaving = isLeaving;
    this.sendToPageAsync = sendToPageAsync;
  }

  public noteLeave(): void {
    this.leave.abort();
    this.leave = new AbortController();
  }

  public reset(): void {
    this.answers.abort(new Error(Resources.webViewInputUnanswered));
    this.answers = new AbortController();
    this.page.abort(new Error(Resources.webViewInputPageGone));
    this.page = new AbortController();
    this.downs.clear();
  }

  public sendAsync(guest: IWebViewContents, method: string, params: JsonObject, call: AbortSignal, noteSent: () => void): Promise<unknown> {
    if (this.held > 0 || !this.frameSessions.isEmpty)
      return this.sendInTurnAsync(guest, method, params, call, noteSent);
    return this.sendToPageAsync(guest, method, params, noteSent);
  }

  private async sendInTurnAsync(guest: IWebViewContents, method: string, params: JsonObject, call: AbortSignal, noteSent: () => void): Promise<unknown> {
    const answers = this.answers.signal;
    const ended = AbortSignal.any([call, this.page.signal]);
    const turn = this.turn;
    const answered = Promise.withResolvers<void>();
    const release = (): void => answered.resolve();
    this.turn = turn.then(() => answered.promise);
    this.held += 1;
    ended.addEventListener(Resources.abortEvent, release);
    try {
      await WebViewFrameTyping.untilAsync(turn, ended);
      const session = method === Resources.insertTextMethod ? await this.findAsync(guest, ended) : await this.findForKeyAsync(guest, params, ended);
      ended.throwIfAborted();
      if (Object.isNull(session))
        return await WebViewFrameTyping.untilAsync(this.sendToPageAsync(guest, method, params, noteSent), answers);
      noteSent();
      return await WebViewFrameTyping.untilAsync(guest.debugger.sendCommand(method, WebViewKeyInput.readFrameInput(method, params), session), answers);
    }
    finally {
      ended.removeEventListener(Resources.abortEvent, release);
      this.held -= 1;
      release();
    }
  }

  private async findForKeyAsync(guest: IWebViewContents, params: JsonObject, ended: AbortSignal): Promise<string | null> {
    const key = String(params[Resources.codeField] ?? params[Resources.keyField]);
    const isUp = params[Resources.typeField] === Resources.keyUpType;
    const down = isUp ? this.downs.get(key) : undefined;
    if (isUp)
      this.downs.delete(key);
    if (!Object.isUndefined(down) && (Object.isNull(down) || this.frameSessions.has(down)))
      return down;
    const session = await this.findUnlessLeavingAsync(guest, ended);
    if (Resources.keyDownInputs.includes(String(params[Resources.typeField])))
      this.downs.set(key, session);
    return session;
  }

  private async findUnlessLeavingAsync(guest: IWebViewContents, ended: AbortSignal): Promise<string | null> {
    if (this.isLeaving())
      return null;
    const leave = this.leave.signal;
    try {
      return await this.findAsync(guest, AbortSignal.any([ended, leave]));
    }
    catch (error) {
      if (ended.aborted || !leave.aborted)
        throw error;
      return null;
    }
  }

  private async findAsync(guest: IWebViewContents, ended: AbortSignal): Promise<string | null> {
    return this.frameSessions.isEmpty ? null : await WebViewFrameTyping.untilAsync(this.frameSessions.findFocusedAsync(guest, ended), ended) ?? null;
  }

  private static async untilAsync<T>(step: Promise<T>, ended: AbortSignal): Promise<T> {
    const settled = new AbortController();
    try {
      await Promise.race([step, ended.aborted ? undefined : once(ended, Resources.abortEvent, { signal: settled.signal })]);
      ended.throwIfAborted();
      return await step;
    }
    finally {
      settled.abort();
    }
  }
}
