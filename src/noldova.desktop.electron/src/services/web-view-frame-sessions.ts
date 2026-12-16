/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { JsonReader } from "@noldova/context.json";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { WebViewPrivacyControls } from "../models/web-view-privacy-controls.js";
import { Resources } from "../resources.js";
import type { WebViewPrintGuard } from "./web-view-print-guard.js";
import type { WebViewPrivacyGuard } from "./web-view-privacy-guard.js";

export class WebViewFrameSessions {
  private readonly view: string;
  private readonly privacyGuard: WebViewPrivacyGuard;
  private readonly printGuard: WebViewPrintGuard;
  private readonly log: (text: string) => void;

  public constructor(view: string, privacyGuard: WebViewPrivacyGuard, printGuard: WebViewPrintGuard, log: (text: string) => void) {
    this.view = view;
    this.privacyGuard = privacyGuard;
    this.printGuard = printGuard;
    this.log = log;
  }

  public receive(guest: IWebViewContents, method: string, params: unknown, page: string): void {
    if (method === Resources.detachedFromTargetEvent)
      this.printGuard.endFrame(JsonReader.fromValue(params).readString(Resources.sessionIdField));
    if (method !== Resources.attachedToTargetEvent)
      return;
    const reader = JsonReader.fromValue(params);
    const session = reader.readString(Resources.sessionIdField);
    const isWorker = reader.hasField(Resources.targetInfoField) && reader.readObject(Resources.targetInfoField).readString(Resources.typeField) !== Resources.frameTarget;
    const isWaiting = reader.hasField(Resources.waitingForDebuggerField) && reader.readBoolean(Resources.waitingForDebuggerField);
    const controls = this.privacyGuard.pageControls;
    setImmediate(() => void (isWorker ? this.privacyGuard.startWorkerAsync(guest, controls, session, isWaiting)
      : this.startAsync(guest, controls, session, page).catch((error: unknown) => this.noteFailure(String(error)))));
  }

  private async startAsync(guest: IWebViewContents, controls: WebViewPrivacyControls, session: string, page: string): Promise<void> {
    const sent = [guest.debugger.sendCommand(Resources.pageEnableMethod, {}, session), ...this.privacyGuard.startFrame(guest, controls, session)];
    this.printGuard.startFrame(guest, session, page);
    await Promise.all([...sent, this.resumeAsync(guest, session)]);
  }

  private async resumeAsync(guest: IWebViewContents, session: string): Promise<void> {
    const isInPlace = await this.printGuard.isInPlaceAsync(guest, session);
    if (!isInPlace && this.printGuard.isAgents) {
      this.printGuard.endFrame(session);
      await guest.debugger.sendCommand(Resources.disableScriptsMethod, { [Resources.valueField]: true }, session);
      this.log(Resources.formatWebViewFrameWithoutScripts(this.view));
    }
    else if (!isInPlace) {
      this.printGuard.keepFromAgents(session);
      this.log(Resources.formatWebViewFrameWithoutRule(this.view));
    }
    await guest.debugger.sendCommand(Resources.runIfWaitingMethod, {}, session);
  }

  private noteFailure(reason: string): void {
    if (!Resources.goneFrameErrors.some(t => reason.includes(t)))
      this.log(Resources.formatWebViewFrameNotStarted(this.view, reason));
  }
}
