/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";
import { WebViewEventKind, type WebViewKeyAccount } from "@noldova/desktop.protocol";

import { WebViewKeyNote } from "../enums/web-view-key-note.js";
import type { IPopUpWindow } from "../interfaces/i-pop-up-window.js";
import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { WebViewEarlyAccounts } from "../models/web-view-early-accounts.js";
import { WebViewKeyRequest } from "../models/web-view-key-request.js";
import { Resources } from "../resources.js";
import { WebViewKeyAccountBox } from "./web-view-key-account-box.js";

export class WebViewSecurityKey {
  private readonly view: string;
  private readonly isOffered: boolean;
  private readonly isAgents: () => boolean;
  private readonly emit: (kind: WebViewEventKind, details: JsonObject) => void;
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly now: () => number;
  private readonly log: (text: string) => void;
  private request: WebViewKeyRequest | null = null;
  private early: WebViewEarlyAccounts | null = null;
  private asked: number = 0;
  private isDeclined: boolean = false;

  public constructor(
    view: string,
    isOffered: boolean,
    isAgents: () => boolean,
    emit: (kind: WebViewEventKind, details: JsonObject) => void,
    waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>,
    now: () => number,
    log: (text: string) => void
  ) {
    this.view = view;
    this.isOffered = isOffered;
    this.isAgents = isAgents;
    this.emit = emit;
    this.waitAsync = waitAsync;
    this.now = now;
    this.log = log;
  }

  public receive(guest: IWebViewContents, method: string, params: unknown, session: string): boolean {
    switch (method) {
      case Resources.bindingCalledEvent:
        return this.takeCall(guest, JsonReader.fromValue(params), session);
      case Resources.frameNavigatedEvent:
        this.noteShown(guest, JsonReader.fromValue(params), session);
        break;
      case Resources.frameDetachedEvent:
        void this.endIfGoneAsync(guest);
        break;
      case Resources.detachedFromTargetEvent:
        if (this.request?.guest === guest && this.request.session === JsonReader.fromValue(params).readString(Resources.sessionIdField))
          this.settle(this.request);
        break;
    }
    return false;
  }

  public answer(id: string, account: string | null): boolean {
    const request = this.request;
    if (Object.isNull(request) || request.id !== id)
      return false;
    if (!Object.isNull(account)) {
      const isKnown = !Object.isNull(request.choose) && request.accounts.some(t => t.id === account);
      if (isKnown)
        request.settle(account);
      return isKnown;
    }
    this.isDeclined = true;
    this.request = null;
    request.settle(null);
    this.stop(request.guest, request.context, request.session);
    return true;
  }

  public choose(contentsId: number, origin: string, accounts: readonly WebViewKeyAccount[], choose: (account: string | null) => void, popUp: IPopUpWindow | null = null): void {
    const request = this.request;
    const [first] = accounts;
    if (this.isAgents() || Object.isUndefined(first) || origin === Resources.nullOrigin)
      choose(null);
    else if (accounts.length === 1)
      choose(first.id);
    else if (Object.isNull(request))
      this.keepEarly(new WebViewEarlyAccounts(contentsId, origin, accounts, choose, popUp, this.now() + Resources.earlyKeyAccountsLimit));
    else if (request.guest.id !== contentsId || (request.frameOrigin ?? request.origin) !== origin || !Object.isNull(request.choose))
      choose(null);
    else {
      request.accounts = accounts.slice(0, Resources.keyAccountsLimit);
      if (Object.isNull(popUp)) {
        request.choose = choose;
        this.tell(request);
      }
      else
        void this.askInPopUpAsync(request, popUp, choose);
    }
  }

  public notePress(): void {
    this.isDeclined = false;
  }

  public end(guest: IWebViewContents | null = null): void {
    this.takeEarly(guest?.id ?? null)?.choose(null);
    const request = this.request;
    if (Object.isNull(request) || (!Object.isNull(guest) && request.guest !== guest))
      return;
    this.settle(request);
    this.stop(request.guest, request.context, request.session);
  }

  private takeCall(guest: IWebViewContents, call: JsonReader, session: string): boolean {
    if (call.readString(Resources.nameField) !== Resources.videoBinding)
      return false;
    const [note, origin = Resources.nullOrigin] = call.readString(Resources.payloadField).split(Resources.nameSeparator);
    const context = call.readNumber(Resources.executionContextIdField);
    if (note === WebViewKeyNote.KeyAsked)
      this.ask(guest, origin, context, session);
    else if (note === WebViewKeyNote.KeyEnded && this.request?.isFrom(guest, context, session) === true)
      this.settle(this.request);
    return note === WebViewKeyNote.KeyAsked || note === WebViewKeyNote.KeyEnded;
  }

  private ask(guest: IWebViewContents, origin: string, context: number, session: string): void {
    const early = this.takeTimely(guest.id);
    if (!this.isOffered || this.isDeclined || !Object.isNull(this.request) || origin === Resources.nullOrigin || this.isAgents()) {
      early?.choose(null);
      this.stop(guest, context, session);
      return;
    }
    this.asked += 1;
    const page = URL.parse(guest.getURL())?.origin ?? Resources.nullOrigin;
    const isOwn = page === Resources.nullOrigin || page === origin;
    this.request = new WebViewKeyRequest(String(this.asked), guest, context, session, isOwn ? origin : page, isOwn ? null : origin);
    this.tell(this.request);
    if (!Object.isNull(early))
      this.choose(early.contentsId, early.origin, early.accounts, early.choose, early.popUp);
  }

  private keepEarly(early: WebViewEarlyAccounts): void {
    this.takeEarly(null)?.choose(null);
    if (!this.isOffered || this.isDeclined) {
      early.choose(null);
      return;
    }
    this.early = early;
    void this.waitAsync(Resources.earlyKeyAccountsLimit, early.limit.signal).then(() => {
      if (this.early === early)
        this.takeEarly(null)?.choose(null);
    }, () => undefined);
  }

  private takeTimely(contentsId: number): WebViewEarlyAccounts | null {
    const early = this.takeEarly(contentsId);
    if (Object.isNull(early) || this.now() < early.deadline)
      return early;
    early.choose(null);
    return null;
  }

  private takeEarly(contentsId: number | null): WebViewEarlyAccounts | null {
    const early = this.early;
    if (Object.isNull(early) || (!Object.isNull(contentsId) && early.contentsId !== contentsId))
      return null;
    this.early = null;
    early.limit.abort();
    return early;
  }

  private async askInPopUpAsync(request: WebViewKeyRequest, popUp: IPopUpWindow, choose: (account: string | null) => void): Promise<void> {
    const ended = new AbortController();
    request.choose = t => {
      ended.abort();
      choose(t);
    };
    const account = await new WebViewKeyAccountBox(popUp, request).askAsync(ended.signal).catch(() => null);
    if (ended.signal.aborted)
      return;
    if (Object.isNull(account)) {
      this.isDeclined = true;
      this.end();
    }
    else
      this.answer(request.id, account);
  }

  private tell(request: WebViewKeyRequest): void {
    this.emit(WebViewEventKind.SecurityKeyRequested, {
      [Resources.idField]: request.id,
      [Resources.originField]: request.origin,
      [Resources.frameOriginField]: request.frameOrigin,
      [Resources.accountsField]: request.accounts.map(t => t.toJson())
    });
  }

  private noteShown(guest: IWebViewContents, params: JsonReader, session: string): void {
    const frame: JsonObject = params.hasField(Resources.frameField) ? params.readObject(Resources.frameField).toJson() : {};
    if (String.isNullOrWhitespace(session) && !Object.isString(frame[Resources.parentIdField])) {
      this.takeEarly(guest.id)?.choose(null);
      if (this.request?.guest === guest)
        this.settle(this.request);
    }
    else
      void this.endIfGoneAsync(guest);
  }

  private async endIfGoneAsync(guest: IWebViewContents): Promise<void> {
    const request = this.request;
    if (Object.isNull(request) || request.guest !== guest)
      return;
    try {
      await WebViewSecurityKey.runAsync(guest, Resources.keyLookScript, request.context, request.session);
    }
    catch {
      if (this.request === request)
        this.settle(request);
    }
  }

  private settle(request: WebViewKeyRequest): void {
    this.request = null;
    request.settle(null);
    this.emit(WebViewEventKind.SecurityKeySettled, { [Resources.idField]: request.id });
  }

  private stop(guest: IWebViewContents, context: number, session: string): void {
    if (guest.isDestroyed())
      return;
    void WebViewSecurityKey.runAsync(guest, Resources.keyStopScript, context, session).catch((error: unknown) => {
      const reason = String(error);
      if (!Resources.goneVideoErrors.some(t => reason.includes(t)))
        this.log(Resources.formatWebViewKeyNotStopped(this.view, reason));
    });
  }

  private static runAsync(guest: IWebViewContents, script: string, context: number, session: string): Promise<unknown> {
    return guest.debugger.sendCommand(Resources.evaluateMethod, {
      [Resources.expressionField]: script,
      [Resources.contextIdField]: context,
      [Resources.silentField]: true
    }, String.isNullOrWhitespace(session) ? undefined : session);
  }
}
