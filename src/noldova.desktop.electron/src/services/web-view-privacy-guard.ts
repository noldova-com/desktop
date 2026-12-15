/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";
import { type WebViewPrivacy, WebViewThirdPartyCookies } from "@noldova/desktop.protocol";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { WebViewPrivacyControls } from "../models/web-view-privacy-controls.js";
import { Resources } from "../resources.js";
import { WebViewPageScript } from "./web-view-page-script.js";
import { WebViewSite } from "./web-view-site.js";

export class WebViewPrivacyGuard {
  private static readonly DETACHED: string = JSON.stringify(Resources.createAttachment(false, false));

  private readonly view: string;
  private readonly readPrivacy: () => WebViewPrivacy | null;
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly log: (text: string) => void;
  private readonly signal: WebViewPageScript;
  private readonly script: WebViewPageScript;
  private guest: IWebViewContents | null = null;
  private wanted: WebViewPrivacyControls = WebViewPrivacyControls.none;
  private wantedOrigin: string | null = null;
  private shown: WebViewPrivacyControls = WebViewPrivacyControls.none;
  private confirmed: WebViewPrivacyControls | null = WebViewPrivacyControls.none;
  private attached: string | null = WebViewPrivacyGuard.DETACHED;
  private attaching: symbol | null = null;
  private isNetworkShared: boolean = false;
  private isNetworkRefused: boolean = false;
  private readonly loading: Map<string | null, WebViewPrivacyControls> = new Map();
  private asked: number = 0;
  private changed: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  private stopping: AbortController = new AbortController();
  private running: Promise<void> | null = null;

  public constructor(view: string, readPrivacy: () => WebViewPrivacy | null, waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, log: (text: string) => void) {
    this.view = view;
    this.readPrivacy = readPrivacy;
    this.waitAsync = waitAsync;
    this.log = log;
    this.signal = new WebViewPageScript(view, log);
    this.script = new WebViewPageScript(view, log);
  }

  public get isPrepared(): boolean {
    return !Object.isNull(this.wantedOrigin);
  }

  private get isSettled(): boolean {
    return this.wanted.equals(this.confirmed) && this.attached === JSON.stringify(this.attachment) && !this.isNetworkRefused && !this.signal.hasLeftovers && !this.script.hasLeftovers
      && !this.signal.isRefused && !this.script.isRefused;
  }

  private get attachment(): JsonObject {
    return Resources.createAttachment(this.shown.isActive || this.wanted.isActive, this.shown.reachesWorkers || this.wanted.reachesWorkers);
  }

  public prepareAsync(guest: IWebViewContents, url: string, isNetworkEnabled: boolean, isRedirect: boolean = false): Promise<void> {
    this.bind(guest);
    this.wantedOrigin = WebViewPrivacyGuard.readOrigin(url);
    return this.useAsync(guest, this.readLoadControls(url, isRedirect), isNetworkEnabled);
  }

  public mayRunOldScript(guest: IWebViewContents, url: string, isRedirect: boolean): boolean {
    const origin = WebViewPrivacyGuard.readOrigin(url);
    if (this.guest !== guest || Object.isNull(origin))
      return false;
    const controls = this.readLoadControls(url, isRedirect);
    const isInPage = (source: string): boolean => source.startsWith(Resources.formatPagePrivacyCheck(origin));
    return this.signal.mayKeepAnother(controls.signal, isInPage) || this.script.mayKeepAnother(controls.script, isInPage);
  }

  public noteNavigation(guest: IWebViewContents): void {
    const url = guest.getURL();
    this.bind(guest);
    const attachment = JSON.stringify(this.attachment);
    this.shown = this.wantedOrigin === WebViewPrivacyGuard.readOrigin(url) ? this.wanted : this.readControls(url);
    if (JSON.stringify(this.attachment) !== attachment)
      void this.useAsync(guest, this.wanted, this.isNetworkShared);
  }

  public async noteStopAsync(guest: IWebViewContents, isNetworkEnabled: boolean): Promise<void> {
    if (this.guest !== guest || this.shown.equals(this.wanted))
      return;
    this.wantedOrigin = null;
    await this.useAsync(guest, this.shown, isNetworkEnabled);
  }

  public reset(): void {
    this.stop();
    this.signal.forget();
    this.script.forget();
    this.guest = null;
    this.wanted = WebViewPrivacyControls.none;
    this.wantedOrigin = null;
    this.shown = WebViewPrivacyControls.none;
    this.confirmed = WebViewPrivacyControls.none;
    this.attached = WebViewPrivacyGuard.DETACHED;
    this.attaching = null;
    this.isNetworkRefused = false;
  }

  public receive(guest: IWebViewContents, method: string, params: unknown): void {
    if (method !== Resources.attachedToTargetEvent)
      return;
    const controls = this.shown;
    const reader = JsonReader.fromValue(params);
    const session = reader.readString(Resources.sessionIdField);
    const isWorker = reader.hasField(Resources.targetInfoField) && reader.readObject(Resources.targetInfoField).readString(Resources.typeField) !== Resources.frameTarget;
    const isWaiting = reader.hasField(Resources.waitingForDebuggerField) && reader.readBoolean(Resources.waitingForDebuggerField);
    setImmediate(() => void (isWorker ? this.startWorkerAsync(guest, controls.workerScript, session, isWaiting) : this.startFrameAsync(guest, controls, session)).catch((error: unknown) => this.noteFailure(String(error))));
  }

  public hides(method: string, isNetworkEnabled: boolean): boolean {
    return this.wanted.isActive && !isNetworkEnabled && method.startsWith(Resources.networkDomainPrefix);
  }

  public absorbs(method: string): boolean {
    return this.wanted.isActive && method === Resources.networkDisableMethod;
  }

  private static readOrigin(url: string): string | null {
    return URL.parse(url)?.origin ?? null;
  }

  private readLoadControls(url: string, isRedirect: boolean): WebViewPrivacyControls {
    if (!isRedirect)
      this.loading.clear();
    const origin = WebViewPrivacyGuard.readOrigin(url);
    const controls = this.loading.get(origin) ?? this.readControls(url);
    this.loading.set(origin, controls);
    return controls;
  }

  private readControls(url: string): WebViewPrivacyControls {
    const privacy = this.readPrivacy();
    const origin = WebViewPrivacyGuard.readOrigin(url);
    if (Object.isNull(privacy) || WebViewSite.isExempt(url, privacy.exemptSites))
      return WebViewPrivacyControls.none;
    const blocksCookies = privacy.thirdPartyCookies === WebViewThirdPartyCookies.Block;
    const signal = !privacy.globalPrivacyControl ? null : Object.isNull(origin) ? Resources.globalPrivacyControlScript : Resources.formatPageSignalScript(origin);
    return Object.isNull(privacy.script) || Object.isNull(origin) ? new WebViewPrivacyControls(blocksCookies, signal, null, null)
      : new WebViewPrivacyControls(blocksCookies, signal, Resources.formatPagePrivacyScript(privacy.script, origin), Resources.formatPrivacyScript(privacy.script, origin));
  }

  private bind(guest: IWebViewContents): void {
    if (this.guest !== guest)
      this.reset();
    this.guest = guest;
  }

  private async useAsync(guest: IWebViewContents, controls: WebViewPrivacyControls, isNetworkEnabled: boolean): Promise<void> {
    this.isNetworkShared = isNetworkEnabled;
    this.asked += 1;
    this.want(controls);
    if (Object.isNull(this.running) && this.isSettled)
      return;
    const asked = this.asked;
    const running = this.running ??= this.settleAsync(guest, this.stopping.signal);
    const abort = new AbortController();
    const late = this.waitAsync(Resources.webViewPrivacyTimeout, abort.signal).then(() => Promise.reject(new Error(Resources.webViewPrivacyLate)), () => undefined);
    try {
      await Promise.race([running, late]);
    }
    catch (error) {
      this.log(Resources.formatWebViewPrivacyNotApplied(this.view, String(error)));
      if (this.running === running && this.asked === asked) {
        this.dropScripts(guest);
        this.stop();
      }
    }
    finally {
      abort.abort();
    }
  }

  private dropScripts(guest: IWebViewContents): void {
    this.signal.drop(guest);
    this.script.drop(guest);
  }

  private want(controls: WebViewPrivacyControls): void {
    if (controls.equals(this.wanted))
      return;
    this.wanted = controls;
    this.changed.resolve();
  }

  private stop(): void {
    this.stopping.abort();
    this.stopping = new AbortController();
    this.changed.resolve();
    this.running = null;
  }

  private async settleAsync(guest: IWebViewContents, signal: AbortSignal): Promise<void> {
    let asked: number;
    do {
      asked = this.asked;
      const controls = this.wanted;
      const applied = this.applyAsync(guest, controls, this.confirmed).then(() => controls);
      let confirmed: WebViewPrivacyControls | null = null;
      this.confirmed = null;
      this.changed = Promise.withResolvers<void>();
      try {
        confirmed = await Promise.race([applied, this.changed.promise.then(() => null)]);
      }
      catch (error) {
        if (!signal.aborted && this.asked === asked) {
          this.dropScripts(guest);
          this.running = null;
          throw error;
        }
      }
      if (signal.aborted)
        return;
      this.confirmed = confirmed;
    } while (!this.isSettled && this.asked !== asked);
    this.running = null;
  }

  private async applyAsync(guest: IWebViewContents, controls: WebViewPrivacyControls, confirmed: WebViewPrivacyControls | null): Promise<void> {
    this.signal.removeLeftovers(guest);
    this.script.removeLeftovers(guest);
    const sent: Promise<unknown>[] = [];
    const attachment = this.attachment;
    const changesNetwork = (controls.isActive !== confirmed?.isActive || this.isNetworkRefused) && !this.isNetworkShared;
    this.isNetworkRefused = false;
    if (changesNetwork && controls.isActive)
      this.send(guest, Resources.networkEnableMethod, Resources.quietNetworkBuffers);
    if (this.attached !== JSON.stringify(attachment)) {
      const attaching = Symbol(Resources.setAutoAttachMethod);
      this.attached = null;
      this.attaching = attaching;
      sent.push(guest.debugger.sendCommand(Resources.setAutoAttachMethod, attachment).then(() => {
        if (this.attaching === attaching)
          this.attached = JSON.stringify(attachment);
      }));
    }
    if (controls.blocksCookies !== confirmed?.blocksCookies)
      sent.push(guest.debugger.sendCommand(Resources.setCookieControlsMethod, Resources.createCookieControls(controls.blocksCookies)));
    if (Object.isNull(controls.signal))
      this.signal.drop(guest);
    else
      this.signal.ensure(guest, controls.signal);
    if (Object.isNull(controls.script))
      this.script.drop(guest);
    else
      this.script.ensure(guest, controls.script);
    if (changesNetwork && !controls.isActive)
      this.send(guest, Resources.networkDisableMethod, {});
    await Promise.all(sent);
  }

  private async startFrameAsync(guest: IWebViewContents, controls: WebViewPrivacyControls, session: string): Promise<void> {
    const scripts = [controls.sendsSignal ? Resources.globalPrivacyControlScript : null, controls.script].filter(t => !Object.isNull(t));
    const sent: Promise<unknown>[] = [];
    if (controls.isActive)
      sent.push(guest.debugger.sendCommand(Resources.setAutoAttachMethod, Resources.createAttachment(true, controls.reachesWorkers), session));
    if (controls.blocksCookies)
      sent.push(guest.debugger.sendCommand(Resources.networkEnableMethod, Resources.quietNetworkBuffers, session),
        guest.debugger.sendCommand(Resources.setCookieControlsMethod, Resources.createCookieControls(true), session));
    if (scripts.length > 0)
      sent.push(guest.debugger.sendCommand(Resources.pageEnableMethod, {}, session));
    for (const script of scripts)
      sent.push(guest.debugger.sendCommand(Resources.addScriptMethod, { [Resources.sourceField]: script, [Resources.runImmediatelyField]: true }, session));
    sent.push(guest.debugger.sendCommand(Resources.runIfWaitingMethod, {}, session));
    await Promise.all(sent);
  }

  private async startWorkerAsync(guest: IWebViewContents, script: string | null, session: string, isWaiting: boolean): Promise<void> {
    const sent: Promise<unknown>[] = [];
    if (!Object.isNull(script))
      sent.push(guest.debugger.sendCommand(Resources.setAutoAttachMethod, Resources.createAttachment(true, true), session));
    if (!Object.isNull(script) && isWaiting)
      sent.push(guest.debugger.sendCommand(Resources.evaluateMethod, { [Resources.expressionField]: script, [Resources.silentField]: true }, session).then(t => this.noteEvaluation(t)));
    sent.push(guest.debugger.sendCommand(Resources.runIfWaitingMethod, {}, session));
    await Promise.all(sent);
  }

  private send(guest: IWebViewContents, method: string, params: object): void {
    void guest.debugger.sendCommand(method, params).catch((error: unknown) => {
      this.isNetworkRefused ||= this.guest === guest;
      this.noteFailure(String(error));
    });
  }

  private noteEvaluation(reply: unknown): void {
    if (Object.isPlainObject(reply) && Object.hasOwn(reply, Resources.exceptionDetailsField))
      this.noteFailure(Resources.workerScriptFailed);
  }

  private noteFailure(reason: string): void {
    if (!Resources.goneFrameErrors.some(t => reason.includes(t)))
      this.log(Resources.formatWebViewPrivacyNotApplied(this.view, reason));
  }
}
