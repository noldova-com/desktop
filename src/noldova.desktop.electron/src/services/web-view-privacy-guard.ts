/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { type WebViewPrivacy, WebViewThirdPartyCookies } from "@noldova/desktop.protocol";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import { WebViewPrivacyControls } from "../models/web-view-privacy-controls.js";
import { Resources } from "../resources.js";
import { WebViewPageScript } from "./web-view-page-script.js";
import { WebViewSite } from "./web-view-site.js";

export class WebViewPrivacyGuard {
  private readonly view: string;
  private readonly readPrivacy: () => WebViewPrivacy | null;
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly log: (text: string) => void;
  private readonly script: WebViewPageScript;
  private guest: IWebViewContents | null = null;
  private wanted: WebViewPrivacyControls = WebViewPrivacyControls.none;
  private confirmed: WebViewPrivacyControls | null = WebViewPrivacyControls.none;
  private isNetworkShared: boolean = false;
  private isNetworkRefused: boolean = false;
  private asked: number = 0;
  private changed: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  private stopping: AbortController = new AbortController();
  private running: Promise<void> | null = null;

  public constructor(view: string, readPrivacy: () => WebViewPrivacy | null, waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, log: (text: string) => void) {
    this.view = view;
    this.readPrivacy = readPrivacy;
    this.waitAsync = waitAsync;
    this.log = log;
    this.script = new WebViewPageScript(view, log);
  }

  private get isSettled(): boolean {
    return this.wanted.equals(this.confirmed) && !this.isNetworkRefused && !this.script.hasLeftovers
      && !(this.wanted.sendsSignal && this.script.isRefused);
  }

  public async prepareAsync(guest: IWebViewContents, url: string, isNetworkEnabled: boolean): Promise<void> {
    if (this.guest !== guest)
      this.reset();
    this.guest = guest;
    this.isNetworkShared = isNetworkEnabled;
    this.asked += 1;
    this.want(this.readControls(url));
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
        this.script.drop(guest);
        this.stop();
      }
    }
    finally {
      abort.abort();
    }
  }

  public reset(): void {
    this.stop();
    this.script.forget();
    this.guest = null;
    this.wanted = WebViewPrivacyControls.none;
    this.confirmed = WebViewPrivacyControls.none;
    this.isNetworkRefused = false;
  }

  public receive(guest: IWebViewContents, method: string, params: unknown): void {
    if (method !== Resources.attachedToTargetEvent)
      return;
    const session = JsonReader.fromValue(params).readString(Resources.sessionIdField);
    setImmediate(() => void this.startFrameAsync(guest, session).catch((error: unknown) => this.noteFailure(String(error))));
  }

  public hides(method: string, isNetworkEnabled: boolean): boolean {
    return this.wanted.isActive && !isNetworkEnabled && method.startsWith(Resources.networkDomainPrefix);
  }

  public absorbs(method: string): boolean {
    return this.wanted.isActive && method === Resources.networkDisableMethod;
  }

  private readControls(url: string): WebViewPrivacyControls {
    const privacy = this.readPrivacy();
    return Object.isNull(privacy) || WebViewSite.isExempt(url, privacy.exemptSites) ? WebViewPrivacyControls.none
      : new WebViewPrivacyControls(privacy.thirdPartyCookies === WebViewThirdPartyCookies.Block, privacy.globalPrivacyControl);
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
          this.script.drop(guest);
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
    this.script.removeLeftovers(guest);
    const sent: Promise<unknown>[] = [];
    const changesActive = controls.isActive !== confirmed?.isActive;
    const changesNetwork = (changesActive || this.isNetworkRefused) && !this.isNetworkShared;
    this.isNetworkRefused = false;
    if (changesNetwork && controls.isActive)
      this.send(guest, Resources.networkEnableMethod, Resources.quietNetworkBuffers);
    if (changesActive)
      sent.push(guest.debugger.sendCommand(Resources.setAutoAttachMethod, Resources.createFrameAttachment(controls.isActive)));
    if (controls.blocksCookies !== confirmed?.blocksCookies)
      sent.push(guest.debugger.sendCommand(Resources.setCookieControlsMethod, Resources.createCookieControls(controls.blocksCookies)));
    if (controls.sendsSignal)
      this.script.ensure(guest, Resources.globalPrivacyControlScript);
    else
      this.script.drop(guest);
    if (changesNetwork && !controls.isActive)
      this.send(guest, Resources.networkDisableMethod, {});
    await Promise.all(sent);
  }

  private async startFrameAsync(guest: IWebViewContents, session: string): Promise<void> {
    const sent: Promise<unknown>[] = [];
    if (this.wanted.isActive)
      sent.push(guest.debugger.sendCommand(Resources.setAutoAttachMethod, Resources.createFrameAttachment(true), session));
    if (this.wanted.blocksCookies)
      sent.push(guest.debugger.sendCommand(Resources.networkEnableMethod, Resources.quietNetworkBuffers, session),
        guest.debugger.sendCommand(Resources.setCookieControlsMethod, Resources.createCookieControls(true), session));
    if (this.wanted.sendsSignal)
      sent.push(guest.debugger.sendCommand(Resources.pageEnableMethod, {}, session),
        guest.debugger.sendCommand(Resources.addScriptMethod, { [Resources.sourceField]: Resources.globalPrivacyControlScript, [Resources.runImmediatelyField]: true }, session));
    sent.push(guest.debugger.sendCommand(Resources.runIfWaitingMethod, {}, session));
    await Promise.all(sent);
  }

  private send(guest: IWebViewContents, method: string, params: object): void {
    void guest.debugger.sendCommand(method, params).catch((error: unknown) => {
      this.isNetworkRefused ||= this.guest === guest;
      this.noteFailure(String(error));
    });
  }

  private noteFailure(reason: string): void {
    if (!Resources.goneFrameErrors.some(t => reason.includes(t)))
      this.log(Resources.formatWebViewPrivacyNotApplied(this.view, reason));
  }
}
