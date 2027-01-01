/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { WebViewSleepAnswer } from "@noldova/desktop.protocol";

import { WebViewFormState } from "../enums/web-view-form-state.js";
import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { IWebViewHistoryEntry } from "../interfaces/i-web-view-history-entry.js";
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import { WebViewFormDocument } from "../models/web-view-form-document.js";
import { WebViewFormFrame } from "../models/web-view-form-frame.js";
import { WebViewHistory } from "../models/web-view-history.js";
import { WebViewSavedSession } from "../models/web-view-saved-session.js";
import { Resources } from "../resources.js";

export class WebViewFormGuard {
  private readonly view: string;
  private readonly isOn: boolean;
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly log: (text: string) => void;
  private readonly noteChange: () => void;
  private readonly sessions: Map<string, string | null> = new Map();
  private guest: IWebViewContents | null = null;
  private judged: readonly IWebViewHistoryEntry[];
  private secretAddresses: ReadonlySet<string> = new Set();
  private page: WebViewFormDocument = new WebViewFormDocument(String.empty, true);
  private earlier: WebViewFormDocument = this.page;
  private answered: IWebViewRequest | null = null;
  private loader: string | null = null;

  public constructor(view: string, isOn: boolean, saved: WebViewSavedSession | null, waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, log: (text: string) => void,
    noteChange: () => void) {
    this.view = view;
    this.isOn = isOn;
    this.judged = Object.isNull(saved) ? [] : saved.history.entries;
    this.waitAsync = waitAsync;
    this.log = log;
    this.noteChange = noteChange;
  }

  public start(guest: IWebViewContents): void {
    if (!this.isOn)
      return;
    if (this.guest !== guest)
      this.show(new WebViewFormDocument(guest.getURL(), true));
    this.guest = guest;
    this.reset();
    void this.addAsync(guest, null);
  }

  public reset(): void {
    this.sessions.clear();
    this.loader = null;
  }

  public forget(): void {
    this.judged = [];
  }

  public receive(guest: IWebViewContents, method: string, params: unknown, sessionId: string): void {
    if (this.guest !== guest)
      return;
    try {
      this.read(guest, method, params, String.isNullOrWhitespace(sessionId) ? null : sessionId);
    }
    catch {
      this.page.isUnknown = true;
    }
  }

  public noteAnswer(request: IWebViewRequest): void {
    if (request.resourceType === Resources.mainFrameResource) {
      this.answered = request;
      return;
    }
    if (request.resourceType !== Resources.subFrameResource)
      return;
    this.page.readFrames.add(WebViewFormGuard.withoutFragment(request.url));
    if (request.method !== Resources.getMethod)
      this.markSecret(this.page);
  }

  public noteDocument(address: string): void {
    const answered = this.answered;
    this.answered = null;
    const isSeen = !Object.isNull(answered) && WebViewFormGuard.withoutFragment(answered.url) === WebViewFormGuard.withoutFragment(address);
    this.show(new WebViewFormDocument(address, !isSeen && WebViewFormGuard.isFromNetwork(address)));
    if (isSeen && answered.method !== Resources.getMethod)
      this.markSecret(this.page);
  }

  public noteAddress(address: string): void {
    this.page.addresses.add(address);
    if (this.page.isSecret)
      this.markSecret(this.page);
  }

  public async judgeAsync(guest: IWebViewContents, history: WebViewHistory): Promise<WebViewHistory | null> {
    if (!this.isOn)
      return history;
    const page = this.page;
    const abort = new AbortController();
    const late = this.waitAsync(Resources.webViewFormTimeout, abort.signal).then(() => WebViewFormState.Unknown, () => WebViewFormState.Unknown);
    const state = await Promise.race([this.askAsync(guest, page).catch(() => WebViewFormState.Unknown), late]);
    abort.abort();
    if (this.page !== page || state === WebViewFormState.Moved)
      return null;
    return this.keep(history, state === WebViewFormState.Clean && !page.isUnknown);
  }

  public async findUnsentAsync(guest: IWebViewContents): Promise<WebViewSleepAnswer | null> {
    const abort = new AbortController();
    const late = this.waitAsync(Resources.webViewFormTimeout, abort.signal).then(() => WebViewSleepAnswer.Unclear, () => WebViewSleepAnswer.Unclear);
    const answer = await Promise.race([this.askUnsentAsync(guest).catch(() => WebViewSleepAnswer.Unclear), late]);
    abort.abort();
    return answer;
  }

  public async findLostAsync(guest: IWebViewContents): Promise<WebViewSleepAnswer | null> {
    const abort = new AbortController();
    const late = this.waitAsync(Resources.webViewFormTimeout, abort.signal).then(() => WebViewSleepAnswer.Unclear, () => WebViewSleepAnswer.Unclear);
    const answer = await Promise.race([this.askLostAsync(guest).catch(() => WebViewSleepAnswer.Unclear), late]);
    abort.abort();
    return answer;
  }

  public async settleAsync(guest: IWebViewContents): Promise<boolean> {
    const abort = new AbortController();
    const late = this.waitAsync(Resources.webViewFormSettleTimeout, abort.signal).then(() => false, () => false);
    const isSettled = await Promise.race([this.askSettledAsync(guest).catch(() => false), late]);
    abort.abort();
    return isSettled;
  }

  public keepJudged(history: WebViewHistory): WebViewHistory {
    return this.isOn ? this.keep(history, false) : history;
  }

  private read(guest: IWebViewContents, method: string, params: unknown, session: string | null): void {
    if (method === Resources.attachedToTargetEvent)
      this.startFrame(guest, JsonReader.fromValue(params), session);
    else if (method === Resources.detachedFromTargetEvent)
      this.endSession(JsonReader.fromValue(params).readString(Resources.sessionIdField));
    else if (method === Resources.frameAttachedEvent)
      this.noteFrame(JsonReader.fromValue(params));
    else if (method === Resources.frameDetachedEvent)
      this.noteDetached(JsonReader.fromValue(params));
    else if (method === Resources.frameNavigatedEvent)
      this.noteFrameDocument(guest, JsonReader.fromValue(params).readObject(Resources.frameField), session);
    else if (method === Resources.bindingCalledEvent)
      this.noteSecret(JsonReader.fromValue(params));
  }

  private keep(history: WebViewHistory, isClean: boolean): WebViewHistory {
    const states = new Set(this.judged.map(t => t.pageState));
    const entries = history.entries.map((t, index) => {
      if (this.secretAddresses.has(t.url))
        return WebViewSavedSession.withState(t, undefined);
      if (isClean && index === history.index || states.has(t.pageState))
        return t;
      const judged = this.judged[index];
      return WebViewSavedSession.withState(t, judged?.url === t.url ? judged.pageState : undefined);
    });
    this.judged = entries;
    const present = new Set([...entries.map(t => t.url), ...this.page.addresses, ...this.earlier.addresses]);
    this.secretAddresses = new Set([...this.secretAddresses].filter(t => present.has(t)));
    return new WebViewHistory(entries, history.index);
  }

  private async askAsync(guest: IWebViewContents, page: WebViewFormDocument): Promise<WebViewFormState> {
    const loader = this.loader;
    const frames = await this.readFramesAsync(guest);
    if (!Object.isNull(loader) && frames[0]?.loader !== loader)
      return WebViewFormState.Moved;
    const states = await Promise.all(frames.map(t => this.askFrameAsync(guest, page, t).catch(() => WebViewFormState.Unknown)));
    const after = await this.readFramesAsync(guest);
    if (frames.map(t => t.key).join() !== after.map(t => t.key).join())
      return WebViewFormState.Moved;
    if (states.includes(WebViewFormState.Secret))
      this.markSecret(page);
    return states.every(t => t === WebViewFormState.Clean) && frames.length === guest.readFrameIds().length ? WebViewFormState.Clean : WebViewFormState.Unknown;
  }

  private async askUnsentAsync(guest: IWebViewContents): Promise<WebViewSleepAnswer | null> {
    const frames = await this.readFramesAsync(guest);
    const unsent = await Promise.all(frames.map(async t => (await this.askScriptAsync(guest, t)).readBoolean(Resources.isUnsentField)));
    if (unsent.includes(true))
      return WebViewSleepAnswer.TypedText;
    return frames.length === guest.readFrameIds().length ? null : WebViewSleepAnswer.Unclear;
  }

  private async askLostAsync(guest: IWebViewContents): Promise<WebViewSleepAnswer | null> {
    const frames = await this.readFramesAsync(guest);
    const answers = await Promise.all(frames.map(t => this.askScriptAsync(guest, t)));
    const isWhole = frames.length === guest.readFrameIds().length;
    const isKept = isWhole && !this.page.isUnknown && ![...this.page.addresses].some(t => this.secretAddresses.has(t)) &&
      answers.every(t => t.readString(Resources.stateField) === WebViewFormState.Clean);
    if (answers.some(t => t.readBoolean(Resources.isLostField) || !isKept && t.readBoolean(Resources.isUnsentField)))
      return WebViewSleepAnswer.TypedText;
    return isWhole ? null : WebViewSleepAnswer.Unclear;
  }

  private async askSettledAsync(guest: IWebViewContents): Promise<boolean> {
    const frames = await this.readFramesAsync(guest);
    await Promise.all(frames.map(t => this.askScriptAsync(guest, t, Resources.formSettledScript)));
    return true;
  }

  private async askScriptAsync(guest: IWebViewContents, frame: WebViewFormFrame, script: string = Resources.formReadScript): Promise<JsonReader> {
    const session = frame.session ?? undefined;
    const world = JsonReader.fromValue(await guest.debugger.sendCommand(Resources.createIsolatedWorldMethod,
      { [Resources.frameIdField]: frame.id, [Resources.worldNameField]: Resources.formWorld }, session));
    return JsonReader.fromValue(await guest.debugger.sendCommand(Resources.evaluateMethod, {
      [Resources.contextIdField]: world.readInteger(Resources.executionContextIdField),
      [Resources.expressionField]: script,
      [Resources.awaitPromiseField]: true,
      [Resources.returnByValueField]: true
    }, session)).readObject(Resources.resultField).readObject(Resources.valueField);
  }

  private async askFrameAsync(guest: IWebViewContents, page: WebViewFormDocument, frame: WebViewFormFrame): Promise<WebViewFormState> {
    const reply = await this.askScriptAsync(guest, frame);
    const state = reply.readString(Resources.stateField);
    page.scripts.add(reply.readString(Resources.scriptField));
    if (state === WebViewFormState.Secret)
      return WebViewFormState.Secret;
    if (state !== WebViewFormState.Clean)
      return WebViewFormState.Unknown;
    page.answeredFrames.add(frame.id);
    return WebViewFormState.Clean;
  }

  private async readFramesAsync(guest: IWebViewContents): Promise<readonly WebViewFormFrame[]> {
    const trees = await Promise.all([null, ...this.sessions.keys()].map(async t =>
      WebViewFormGuard.readFrames(JsonReader.fromValue(await guest.debugger.sendCommand(Resources.getFrameTreeMethod, {}, t ?? undefined)).readObject(Resources.frameTreeField), t)));
    return trees.flat();
  }

  private static readFrames(tree: JsonReader, session: string | null): readonly WebViewFormFrame[] {
    const frame = tree.readObject(Resources.frameField);
    const children = tree.hasField(Resources.childFramesField) ? tree.readObjectArray(Resources.childFramesField) : [];
    return [new WebViewFormFrame(session, frame.readString(Resources.idField), frame.readString(Resources.loaderIdField)), ...children.flatMap(t => WebViewFormGuard.readFrames(t, session))];
  }

  private endSession(session: string): void {
    this.sessions.delete(session);
    for (const [inner, outer] of [...this.sessions])
      if (outer === session)
        this.endSession(inner);
  }

  private startFrame(guest: IWebViewContents, reader: JsonReader, outer: string | null): void {
    const target = reader.hasField(Resources.targetInfoField) ? reader.readObject(Resources.targetInfoField) : null;
    if (Object.isNull(target) || target.readString(Resources.typeField) !== Resources.frameTarget)
      return;
    const session = reader.readString(Resources.sessionIdField);
    this.sessions.set(session, outer);
    setImmediate(() => void this.addAsync(guest, session));
  }

  private noteFrame(reader: JsonReader): void {
    const frame = reader.readString(Resources.frameIdField);
    this.page.frames.add(frame);
    if (reader.hasField(Resources.stackField))
      this.page.scriptedFrames.add(frame);
  }

  private noteDetached(reader: JsonReader): void {
    if (reader.readString(Resources.reasonField) !== Resources.removeReason)
      return;
    const frame = reader.readString(Resources.frameIdField);
    const page = this.earlier.frames.has(frame) && !this.page.frames.has(frame) ? this.earlier : this.page;
    if (!page.scriptedFrames.has(frame) && !page.answeredFrames.has(frame))
      page.isUnknown = true;
  }

  private noteFrameDocument(guest: IWebViewContents, frame: JsonReader, session: string | null): void {
    const address = frame.readString(Resources.urlField);
    if (Object.isNull(session) && !frame.hasField(Resources.parentIdField))
      this.loader = frame.readString(Resources.loaderIdField);
    else if (WebViewFormGuard.isFromNetwork(address) && !this.page.readFrames.has(WebViewFormGuard.withoutFragment(address)))
      this.page.isUnknown = true;
    void this.bindAsync(guest, frame.readString(Resources.idField), session);
  }

  private noteSecret(reader: JsonReader): void {
    if (reader.readString(Resources.nameField) !== Resources.formBinding)
      return;
    const script = reader.readString(Resources.payloadField);
    const known = [this.page, this.earlier].filter(t => t.scripts.has(script));
    for (const page of known.length > 0 ? known : [this.page, this.earlier])
      this.markSecret(page);
  }

  private markSecret(page: WebViewFormDocument): void {
    this.secretAddresses = new Set([...this.secretAddresses, ...page.addresses]);
    if (page.isSecret)
      return;
    page.isSecret = true;
    this.noteChange();
  }

  private show(page: WebViewFormDocument): void {
    this.earlier = this.page;
    this.page = page;
  }

  private async addAsync(guest: IWebViewContents, session: string | null): Promise<void> {
    try {
      await Promise.all([
        guest.debugger.sendCommand(Resources.addScriptMethod,
          { [Resources.sourceField]: Resources.formScript, [Resources.worldNameField]: Resources.formWorld, [Resources.runImmediatelyField]: true }, session ?? undefined),
        guest.debugger.sendCommand(Resources.addBindingMethod, Resources.formBindingParams, session ?? undefined)
      ]);
    }
    catch (error) {
      this.noteFailure(String(error));
    }
  }

  private async bindAsync(guest: IWebViewContents, frame: string, session: string | null): Promise<void> {
    try {
      await guest.debugger.sendCommand(Resources.createIsolatedWorldMethod, { [Resources.frameIdField]: frame, [Resources.worldNameField]: Resources.formWorld }, session ?? undefined);
      await guest.debugger.sendCommand(Resources.removeBindingMethod, { [Resources.nameField]: Resources.formBinding }, session ?? undefined);
      await guest.debugger.sendCommand(Resources.addBindingMethod, Resources.formBindingParams, session ?? undefined);
    }
    catch (error) {
      this.noteFailure(String(error));
    }
  }

  private noteFailure(reason: string): void {
    if (![...Resources.goneFrameErrors, ...Resources.goneDocumentErrors].some(t => reason.includes(t)))
      this.log(Resources.formatWebViewFormsNotWatched(this.view, reason));
  }

  private static isFromNetwork(address: string): boolean {
    return Resources.webViewSchemes.some(t => address.startsWith(t));
  }

  private static withoutFragment(address: string): string {
    const start = address.indexOf(Resources.hashPrefix);
    return start < 0 ? address : address.slice(0, start);
  }
}
