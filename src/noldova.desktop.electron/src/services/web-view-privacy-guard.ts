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
  private blocksCookies: boolean = false;
  private sendsSignal: boolean = false;
  private applied: Promise<unknown> = Promise.resolve();
  private confirmed: Promise<unknown> = this.applied;
  private unsure: IWebViewContents | null = null;

  public constructor(view: string, readPrivacy: () => WebViewPrivacy | null, waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>, log: (text: string) => void) {
    this.view = view;
    this.readPrivacy = readPrivacy;
    this.waitAsync = waitAsync;
    this.log = log;
    this.script = new WebViewPageScript(view, log);
  }

  private get isActive(): boolean {
    return this.blocksCookies || this.sendsSignal;
  }

  public async prepareAsync(guest: IWebViewContents, url: string, isNetworkEnabled: boolean): Promise<void> {
    if (this.guest !== guest)
      this.reset();
    this.guest = guest;
    const isUnsure = this.unsure === guest;
    this.unsure = null;
    const privacy = this.readPrivacy();
    const isGuarded = !Object.isNull(privacy) && !WebViewSite.isExempt(url, privacy.exemptSites);
    const blocksCookies = isGuarded && privacy.thirdPartyCookies === WebViewThirdPartyCookies.Block;
    const sendsSignal = isGuarded && privacy.globalPrivacyControl;
    if (isUnsure || blocksCookies !== this.blocksCookies || sendsSignal !== this.sendsSignal)
      this.applied = this.applyAsync(guest, blocksCookies, sendsSignal, isNetworkEnabled, isUnsure || this.applied !== this.confirmed);
    else if (!this.isActive)
      return;
    else if (this.sendsSignal)
      this.script.restore(guest, Resources.globalPrivacyControlScript);
    const applied = this.applied;
    const abort = new AbortController();
    const late = this.waitAsync(Resources.webViewPrivacyTimeout, abort.signal).then(() => Promise.reject(new Error(Resources.webViewPrivacyLate)), () => undefined);
    try {
      await Promise.race([applied, late]);
      this.confirmed = applied;
    }
    catch (error) {
      this.log(Resources.formatWebViewPrivacyNotApplied(this.view, String(error)));
      if (applied === this.applied) {
        this.script.drop(guest);
        this.reset();
        this.guest = guest;
        this.unsure = guest;
      }
    }
    finally {
      abort.abort();
    }
  }

  public reset(): void {
    this.unsure = null;
    this.guest = null;
    this.blocksCookies = false;
    this.sendsSignal = false;
    this.applied = Promise.resolve();
    this.confirmed = this.applied;
  }

  public receive(guest: IWebViewContents, method: string, params: unknown): void {
    if (method !== Resources.attachedToTargetEvent)
      return;
    const session = JsonReader.fromValue(params).readString(Resources.sessionIdField);
    setImmediate(() => void this.startFrameAsync(guest, session).catch((error: unknown) => this.noteFailure(String(error))));
  }

  public hides(method: string, isNetworkEnabled: boolean): boolean {
    return this.isActive && !isNetworkEnabled && method.startsWith(Resources.networkDomainPrefix);
  }

  public absorbs(method: string): boolean {
    return this.isActive && method === Resources.networkDisableMethod;
  }

  private async applyAsync(guest: IWebViewContents, blocksCookies: boolean, sendsSignal: boolean, isNetworkEnabled: boolean, sendsAll: boolean): Promise<void> {
    const wasActive = this.isActive;
    const changesCookies = sendsAll || blocksCookies !== this.blocksCookies;
    const changesSignal = sendsSignal !== this.sendsSignal;
    this.blocksCookies = blocksCookies;
    this.sendsSignal = sendsSignal;
    const isActive = this.isActive;
    const sent: Promise<unknown>[] = [];
    if (isActive && (sendsAll || !wasActive) && !isNetworkEnabled)
      this.send(guest, Resources.networkEnableMethod, Resources.quietNetworkBuffers);
    if (sendsAll || isActive !== wasActive)
      sent.push(guest.debugger.sendCommand(Resources.setAutoAttachMethod, Resources.createFrameAttachment(isActive)));
    if (changesCookies)
      sent.push(guest.debugger.sendCommand(Resources.setCookieControlsMethod, Resources.createCookieControls(blocksCookies)));
    if (changesSignal && sendsSignal)
      this.script.add(guest, Resources.globalPrivacyControlScript);
    if (changesSignal && !sendsSignal)
      this.script.drop(guest);
    if (!isActive && !isNetworkEnabled)
      this.send(guest, Resources.networkDisableMethod, {});
    await Promise.all(sent);
  }

  private async startFrameAsync(guest: IWebViewContents, session: string): Promise<void> {
    const sent: Promise<unknown>[] = [];
    if (this.isActive)
      sent.push(guest.debugger.sendCommand(Resources.setAutoAttachMethod, Resources.createFrameAttachment(true), session));
    if (this.blocksCookies)
      sent.push(guest.debugger.sendCommand(Resources.networkEnableMethod, Resources.quietNetworkBuffers, session),
        guest.debugger.sendCommand(Resources.setCookieControlsMethod, Resources.createCookieControls(true), session));
    if (this.sendsSignal)
      sent.push(guest.debugger.sendCommand(Resources.pageEnableMethod, {}, session),
        guest.debugger.sendCommand(Resources.addScriptMethod, { [Resources.sourceField]: Resources.globalPrivacyControlScript, [Resources.runImmediatelyField]: true }, session));
    sent.push(guest.debugger.sendCommand(Resources.runIfWaitingMethod, {}, session));
    await Promise.all(sent);
  }

  private send(guest: IWebViewContents, method: string, params: object): void {
    void guest.debugger.sendCommand(method, params).catch((error: unknown) => this.noteFailure(String(error)));
  }

  private noteFailure(reason: string): void {
    if (!Resources.goneFrameErrors.some(t => reason.includes(t)))
      this.log(Resources.formatWebViewPrivacyNotApplied(this.view, reason));
  }
}
