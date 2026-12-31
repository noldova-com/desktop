/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { IWebViewMagnifyMove } from "../interfaces/i-web-view-magnify-move.js";
import type { IWebViewPermissionRequest } from "../interfaces/i-web-view-permission-request.js";
import type { IWebViewPlace } from "../interfaces/i-web-view-place.js";
import type { IWebViewSwipeMove } from "../interfaces/i-web-view-swipe-move.js";
import type { WebViewPagePress } from "../models/web-view-page-press.js";
import type { WebViewPrivacyControls } from "../models/web-view-privacy-controls.js";
import { Resources } from "../resources.js";
import { WebViewAbsentRule } from "./web-view-absent-rule.js";
import { WebViewFileRule } from "./web-view-file-rule.js";
import { WebViewFocusedFrame } from "./web-view-focused-frame.js";
import { WebViewFrameRoom } from "./web-view-frame-room.js";
import { WebViewHistoryPress } from "./web-view-history-press.js";
import { WebViewPressRule } from "./web-view-press-rule.js";
import type { WebViewPrintGuard } from "./web-view-print-guard.js";
import type { WebViewPrivacyGuard } from "./web-view-privacy-guard.js";
import { WebViewSmallVideo } from "./web-view-small-video.js";

export class WebViewFrameSessions {
  private readonly view: string;
  private readonly privacyGuard: WebViewPrivacyGuard;
  private readonly printGuard: WebViewPrintGuard;
  private readonly log: (text: string) => void;
  private readonly historyScript: string | null;
  private readonly tracksFrames: boolean;
  private readonly sessions: Set<string> = new Set();
  private readonly pdfViewers: Set<string> = new Set();
  private readonly workers: Map<string, string> = new Map();
  private readonly frames: Map<string, string> = new Map();
  private readonly room: WebViewFrameRoom = new WebViewFrameRoom();
  private takesFiles: boolean = false;

  public constructor(view: string, privacyGuard: WebViewPrivacyGuard, printGuard: WebViewPrintGuard, log: (text: string) => void, historyScript: string | null = null, tracksFrames: boolean = false) {
    this.view = view;
    this.privacyGuard = privacyGuard;
    this.printGuard = printGuard;
    this.log = log;
    this.historyScript = historyScript;
    this.tracksFrames = tracksFrames;
  }

  public get isEmpty(): boolean {
    return this.sessions.size === 0;
  }

  public has(session: string): boolean {
    return this.sessions.has(session);
  }

  public findFocusedAsync(guest: IWebViewContents, ended: AbortSignal): Promise<string | undefined> {
    return WebViewFocusedFrame.findSessionAsync(guest, this.frames, ended);
  }

  public takeFiles(guest: IWebViewContents | null, takesFiles: boolean): void {
    this.takesFiles = takesFiles;
    if (Object.isNull(guest) || guest.isDestroyed())
      return;
    for (const session of [undefined, ...this.sessions])
      void WebViewFileRule.changeDropsAsync(guest, t => this.noteDrops(t), takesFiles, session);
  }

  public skipWorkers(isSkipped: boolean, isNetworkEnabled: boolean): void {
    const pageWorkers = [...this.workers].filter(([, type]) => type !== Resources.serviceWorkerTarget).map(([session]) => session);
    this.privacyGuard.setControlled(isSkipped, isNetworkEnabled, [...this.sessions, ...pageWorkers]);
  }

  public wasPressedAsync(guest: IWebViewContents, request: IWebViewPermissionRequest): Promise<boolean> {
    return WebViewPressRule.wasPressedAsync(guest, request, [...this.sessions]);
  }

  public readPagePressAsync(guest: IWebViewContents): Promise<WebViewPagePress | null> {
    return WebViewPressRule.readPagePressAsync(guest);
  }

  public hasLinkAsync(guest: IWebViewContents, address: string, isFocusCounted: boolean): Promise<boolean> {
    return guest.hasLinkAsync(address, isFocusCounted, [...this.sessions]);
  }

  public keepsSidewaysAsync(guest: IWebViewContents, move: IWebViewSwipeMove, since: number): Promise<boolean> {
    return this.room.keepsAsync(guest, move, since);
  }

  public findPlaceAsync(guest: IWebViewContents, move: IWebViewMagnifyMove): Promise<IWebViewPlace | null> {
    return this.room.findPlaceAsync(guest, move);
  }

  public get holdsPdf(): boolean {
    return this.pdfViewers.size > 0;
  }

  public async hasUnsavedPdfAsync(guest: IWebViewContents): Promise<boolean | null> {
    const answers = await Promise.all([...this.pdfViewers].map(t => WebViewFrameSessions.isUnsavedAsync(guest, t)));
    return !answers.includes(true) && answers.includes(null) ? null : answers.includes(true);
  }

  public reset(): void {
    this.sessions.clear();
    this.pdfViewers.clear();
    this.workers.clear();
    this.frames.clear();
    this.room.reset();
  }

  public receive(guest: IWebViewContents, method: string, params: unknown, page: string, session: string): void {
    if (method === Resources.frameNavigatedEvent)
      this.noteShown(guest, JsonReader.fromValue(params), String.isNullOrWhitespace(session) ? undefined : session);
    if (method === Resources.frameDetachedEvent)
      this.room.leave(JsonReader.fromValue(params).readString(Resources.frameIdField), session);
    if (method === Resources.detachedFromTargetEvent) {
      const ended = JsonReader.fromValue(params).readString(Resources.sessionIdField);
      this.sessions.delete(ended);
      this.pdfViewers.delete(ended);
      this.workers.delete(ended);
      for (const [frame, session] of this.frames)
        if (session === ended)
          this.frames.delete(frame);
      this.room.endSession(ended);
      this.printGuard.endFrame(ended);
    }
    const restarted = method === Resources.workerRestartedEvent ? this.workers.get(session) : undefined;
    if (!Object.isUndefined(restarted))
      setImmediate(() => void this.privacyGuard.startWorkerAsync(guest, this.privacyGuard.pageControls, session, restarted, true));
    if (method !== Resources.attachedToTargetEvent)
      return;
    const reader = JsonReader.fromValue(params);
    const target = reader.readString(Resources.sessionIdField);
    const info = reader.hasField(Resources.targetInfoField) ? reader.readObject(Resources.targetInfoField) : null;
    const type = Object.isNull(info) ? Resources.frameTarget : info.readString(Resources.typeField);
    const isWorker = type !== Resources.frameTarget;
    const isWaiting = reader.hasField(Resources.waitingForDebuggerField) && reader.readBoolean(Resources.waitingForDebuggerField);
    const controls = this.privacyGuard.pageControls;
    const isInPdf = this.pdfViewers.has(session);
    if (isWorker)
      this.workers.set(target, type);
    else
      this.sessions.add(target);
    if (!isWorker && !Object.isNull(info) && info.hasField(Resources.targetIdField))
      this.frames.set(info.readString(Resources.targetIdField), target);
    setImmediate(() => void (isWorker ? this.privacyGuard.startWorkerAsync(guest, controls, target, type, isWaiting)
      : this.startAsync(guest, controls, target, page, isInPdf).catch((error: unknown) => this.noteFailure(String(error)))));
  }

  private async startAsync(guest: IWebViewContents, controls: WebViewPrivacyControls, session: string, page: string, isInPdf: boolean): Promise<void> {
    const sent = [guest.debugger.sendCommand(Resources.pageEnableMethod, {}, session), WebViewSmallVideo.hearAsync(guest, session),
      ...this.privacyGuard.startFrame(guest, controls, session), WebViewAbsentRule.removeAsync(guest, session),
      ...Object.isNull(this.historyScript) ? [] : [WebViewHistoryPress.hearAsync(guest, this.historyScript, session)]];
    const choosers = WebViewFileRule.refuseChoosersAsync(guest, session);
    this.printGuard.startFrame(guest, session, page, isInPdf);
    await Promise.all([...sent, WebViewFileRule.refuseDropsAsync(guest, t => this.noteDrops(t), session), this.resumeAsync(guest, session, choosers)]);
  }

  private async resumeAsync(guest: IWebViewContents, session: string, choosers: Promise<void>): Promise<void> {
    await Promise.all([this.waitForAnswerAsync(Resources.interceptFileChooserMethod, choosers), this.printGuard.isInPlaceAsync(guest, session)]);
    const isInPlace = await this.printGuard.isInPlaceAsync(guest, session);
    let lacks: string | null = null;
    if (!isInPlace && this.printGuard.isAgents) {
      this.printGuard.endFrame(session);
      const isOff = await this.waitForAnswerAsync(Resources.disableScriptsMethod, guest.debugger.sendCommand(Resources.disableScriptsMethod, { [Resources.valueField]: true }, session));
      lacks = isOff ? Resources.formatWebViewFrameWithoutScripts(this.view) : null;
    }
    else if (!isInPlace) {
      this.printGuard.keepFromAgents(session);
      lacks = Resources.formatWebViewFrameWithoutRule(this.view);
    }
    await guest.debugger.sendCommand(Resources.runIfWaitingMethod, {}, session);
    if (!Object.isNull(lacks))
      this.log(lacks);
  }

  private async waitForAnswerAsync(method: string, answer: Promise<unknown>): Promise<boolean> {
    const confirmed = answer.then(() => true, WebViewFrameSessions.passGone);
    if (await this.printGuard.isAnsweredAsync(confirmed))
      return confirmed;
    this.log(Resources.formatWebViewFrameNotAnswered(this.view, method));
    void confirmed.catch((error: unknown) => this.log(Resources.formatWebViewFrameRefusedLate(this.view, method, String(error))));
    return false;
  }

  private static passGone(error: unknown): boolean {
    if (!Resources.goneFrameErrors.some(t => String(error).includes(t)))
      throw error;
    return false;
  }

  private static async isUnsavedAsync(guest: IWebViewContents, session: string): Promise<boolean | null> {
    try {
      const answer = JsonReader.fromValue(await guest.debugger.sendCommand(Resources.evaluateMethod, {
        [Resources.expressionField]: Resources.unsavedPdfExpression,
        [Resources.awaitPromiseField]: true,
        [Resources.returnByValueField]: true,
        [Resources.silentField]: true
      }, session));
      return answer.readObject(Resources.resultField).readBoolean(Resources.valueField);
    }
    catch (error) {
      return Resources.goneFrameErrors.some(t => String(error).includes(t)) ? false : null;
    }
  }

  private noteShown(guest: IWebViewContents, params: JsonReader, session?: string): void {
    const frame: JsonObject = params.hasField(Resources.frameField) ? params.readObject(Resources.frameField).toJson() : {};
    const id = frame[Resources.idField];
    if (!Object.isUndefined(session) && String(frame[Resources.urlField]).startsWith(Resources.pdfViewerAddress))
      this.pdfViewers.add(session);
    if (!Object.isString(id))
      return;
    void WebViewFileRule.refuseDropsOnPageAsync(guest, t => this.noteDrops(t), id, this.takesFiles, session);
    const parent = frame[Resources.parentIdField];
    const shown = this.tracksFrames ? this.room.show(id, Object.isString(parent) ? parent : null, session ?? String.empty) : null;
    if (!Object.isNull(this.historyScript))
      void WebViewHistoryPress.hearFrameAsync(guest, id, session).then(t => Object.isNull(shown) ? undefined : this.room.note(shown, t)).catch((error: unknown) => this.noteUnheard(String(error)));
  }

  private noteDrops(reason: string): void {
    this.log(Resources.formatWebViewTakesDrops(this.view, reason));
  }

  private noteUnheard(reason: string): void {
    if (![...Resources.goneFrameErrors, ...Resources.goneDocumentErrors].some(t => reason.includes(t)))
      this.log(Resources.formatWebViewHistoryNotHeard(this.view, reason));
  }

  private noteFailure(reason: string): void {
    if (!Resources.goneFrameErrors.some(t => reason.includes(t)))
      this.log(Resources.formatWebViewFrameNotStarted(this.view, reason));
  }
}
