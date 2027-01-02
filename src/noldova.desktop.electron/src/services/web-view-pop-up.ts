/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { isIP } from "node:net";

import "@noldova/context.core";
import type { IKeyStroke, WebViewKeyAccount } from "@noldova/desktop.protocol";

import type { IPopUpWindow } from "../interfaces/i-pop-up-window.js";
import type { IPreventableEvent } from "../interfaces/i-preventable-event.js";
import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { IWebViewInput } from "../interfaces/i-web-view-input.js";
import type { IWebViewInputEvent } from "../interfaces/i-web-view-input-event.js";
import type { IWebViewRedirect } from "../interfaces/i-web-view-redirect.js";
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import type { IWebViewRequestAnswer } from "../interfaces/i-web-view-request-answer.js";
import type { IWebViewResponseAnswer } from "../interfaces/i-web-view-response-answer.js";
import type { IWebViewSession } from "../interfaces/i-web-view-session.js";
import type { WebViewNavigationPolicy } from "../models/web-view-navigation-policy.js";
import { WindowOpenAnswer } from "../models/window-open-answer.js";
import { Resources } from "../resources.js";
import { WebViewShortcutWait } from "./web-view-shortcut-wait.js";
import { WebViewContentsRules } from "./web-view-contents-rules.js";
import { WebViewFrameSessions } from "./web-view-frame-sessions.js";
import { WebViewKeyInput } from "./web-view-key-input.js";
import { WebViewLocalAccess } from "./web-view-local-access.js";
import type { WebViewOriginCheck } from "./web-view-origin-check.js";
import type { WebViewPopUpFilter } from "./web-view-pop-up-filter.js";
import { WebViewPdfViewer } from "./web-view-pdf-viewer.js";
import { WebViewPrintGuard } from "./web-view-print-guard.js";
import type { WebViewPrivacyGuard } from "./web-view-privacy-guard.js";
import type { WebViewSecurityKey } from "./web-view-security-key.js";
import type { WebViewSiteUse } from "./web-view-site-use.js";
import { WebViewSmallVideo } from "./web-view-small-video.js";

export class WebViewPopUp {
  private readonly window: IPopUpWindow;
  private readonly session: IWebViewSession;
  private readonly check: WebViewOriginCheck;
  private readonly readPolicy: () => WebViewNavigationPolicy;
  private readonly shortcutWait: WebViewShortcutWait;
  private readonly isShortcut: (stroke: IKeyStroke) => boolean | string;
  private readonly pressShortcut: (stroke: IKeyStroke, answer: (hasRun: boolean, isWaiting?: boolean) => void) => void;
  private readonly platform: string;
  private readonly privacyGuard: WebViewPrivacyGuard;
  private readonly printGuard: WebViewPrintGuard;
  private readonly filter: WebViewPopUpFilter;
  private readonly siteUse: WebViewSiteUse;
  private readonly frameSessions: WebViewFrameSessions;
  private readonly pdfViewer: WebViewPdfViewer = new WebViewPdfViewer();
  private readonly readFilterScript: () => string | null;
  private readonly noteAddress: (url: string) => void;
  private readonly noteRefusal: (origin: string) => void;
  private readonly closed: () => void;
  private readonly log: (text: string) => void;
  private readonly name: string;
  private readonly smallVideo: WebViewSmallVideo;
  private readonly securityKey: WebViewSecurityKey;
  private readonly local: WebViewLocalAccess;
  private readonly redirects: Set<number> = new Set();
  private readonly pressSecond: (stroke: IKeyStroke) => void;
  private readonly heldKeys: IWebViewInput[] = [];
  private readonly replays: IKeyStroke[] = [];
  private readonly attached: Promise<boolean>;
  private isClosed: boolean = false;

  public constructor(
    opener: string,
    window: IPopUpWindow,
    session: IWebViewSession,
    check: WebViewOriginCheck,
    readPolicy: () => WebViewNavigationPolicy,
    isShortcut: (stroke: IKeyStroke) => boolean | string,
    pressShortcut: (stroke: IKeyStroke, answer: (hasRun: boolean, isWaiting?: boolean) => void) => void,
    platform: string,
    privacyGuard: WebViewPrivacyGuard,
    printGuard: WebViewPrintGuard,
    filter: WebViewPopUpFilter,
    siteUse: WebViewSiteUse,
    readFilterScript: () => string | null,
    noteAddress: (url: string) => void,
    noteRefusal: (origin: string) => void,
    closed: () => void,
    log: (text: string) => void,
    smallVideo: WebViewSmallVideo,
    securityKey: WebViewSecurityKey,
    offersLocal: boolean,
    cancelShortcut: () => void,
    pressSecond: (stroke: IKeyStroke) => void) {
    this.pressSecond = pressSecond;
    this.shortcutWait = new WebViewShortcutWait(cancelShortcut, hint => window.showOrigin(hint));
    this.local = new WebViewLocalAccess(check, offersLocal);
    this.smallVideo = smallVideo;
    this.securityKey = securityKey;
    this.window = window;
    this.session = session;
    this.check = check;
    this.readPolicy = readPolicy;
    this.isShortcut = isShortcut;
    this.pressShortcut = pressShortcut;
    this.platform = platform;
    this.privacyGuard = privacyGuard;
    this.printGuard = printGuard;
    this.filter = filter;
    this.siteUse = siteUse;
    this.readFilterScript = readFilterScript;
    this.noteAddress = noteAddress;
    this.noteRefusal = noteRefusal;
    this.closed = closed;
    this.log = log;
    this.name = Resources.formatPopUpName(opener);
    this.frameSessions = new WebViewFrameSessions(this.name, privacyGuard, printGuard, log);
    this.listen(window.contents);
    this.attached = this.attachAsync(window.contents);
  }

  public get contents(): IWebViewContents {
    return this.window.contents;
  }

  public get isFocused(): boolean {
    return this.window.isFocused();
  }

  public chooseKeyAccount(origin: string, accounts: readonly WebViewKeyAccount[], choose: (account: string | null) => void): void {
    this.securityKey.choose(this.window.contents.id, origin, accounts, choose, this.window);
  }

  public async judgeRequestAsync(request: IWebViewRequest): Promise<IWebViewRequestAnswer> {
    if (this.pdfViewer.takesRequest(request, this.redirects.has(request.id))) {
      this.pdfViewer.noteAdmitted(request);
      return { cancel: this.isClosed };
    }
    const contents = this.window.contents;
    const isPage = request.resourceType === Resources.mainFrameResource;
    const policy = this.readPolicy();
    if (isPage || request.resourceType === Resources.subFrameResource)
      this.noteAddress(request.url);
    const local = WebViewLocalAccess.listed(this.local.judge(request, this.redirects.has(request.id), policy));
    const allows = await this.attached && !this.isClosed && this.allows(request, policy, local)
      && await this.connectsAsync(request.url, WebViewPopUp.join(policy, local), !Object.isNull(policy.permission), isPage || request.resourceType === Resources.subFrameResource);
    const [answer] = allows
      ? await Promise.all([this.filter.judgeAsync(request), isPage ? this.privacyGuard.prepareAsync(contents, request.url, false, this.redirects.has(request.id)) : undefined])
      : [{ cancel: true }];
    if (!answer.cancel && !this.isClosed && !this.check.isOwnEndpoint(request.url) && this.allows(request, this.readPolicy(), local))
      return answer;
    this.redirects.delete(request.id);
    this.noteRequestEnd(request.id);
    if (isPage && !this.isClosed)
      this.refusePage(request.url, local);
    return { cancel: true };
  }

  public async judgeResponseAsync(request: IWebViewRequest): Promise<IWebViewResponseAnswer> {
    if (WebViewPdfViewer.isOwnRequest(request))
      return { cancel: false };
    this.pdfViewer.noteResponse(request);
    const contents = this.window.contents;
    this.redirects.delete(request.id);
    const isPage = request.resourceType === Resources.mainFrameResource;
    const isRuled = isPage && !WebViewPdfViewer.isDocument(request) ? await this.printGuard.isInPlaceAsync(contents) : true;
    if (this.isClosed || !await this.reachesAsync(request))
      return { cancel: true };
    await this.filter.injectAsync(request);
    if (this.isClosed)
      return { cancel: true };
    this.filter.startCommit(request);
    if (isPage)
      this.local.noteAnswer(request.id);
    if (isRuled)
      return { cancel: false };
    this.log(Resources.formatWebViewPageWithoutDialogs(this.name));
    return { cancel: false, responseHeaders: WebViewPrintGuard.withoutDialogs(request.responseHeaders ?? {}) };
  }

  public noteRedirect(redirect: IWebViewRedirect): void {
    this.redirects.add(redirect.id);
    this.noteAddress(redirect.redirectURL);
  }

  public noteRequestEnd(requestId: number): void {
    this.local.endRequest(requestId);
    this.filter.noteRequestEnd(requestId);
  }

  public noteDownload(url: string): void {
    this.filter.noteDownload(url);
  }

  public isIn(session: IWebViewSession): boolean {
    return this.session === session;
  }

  public close(): void {
    this.end();
    if (!this.window.isDestroyed())
      this.window.close();
  }

  public closeAfterEvent(): void {
    this.end();
    setImmediate(() => this.close());
  }

  private refusePage(url: string, local: readonly string[]): void {
    this.log(Resources.formatWebViewPopUpPageRefused(this.name));
    const { origin, protocol } = new URL(url);
    const policy = this.readPolicy();
    if (!Resources.webViewSchemes.includes(protocol) || (this.check.isUnlimited && !Object.isNull(policy.permission)) || !Object.isNull(this.local.offersPage(url, policy))
      || this.check.allowsNavigation(origin, WebViewPopUp.join(policy, local), false, !Object.isNull(policy.permission)))
      return;
    this.close();
    this.noteRefusal(origin);
  }

  private allows(request: IWebViewRequest, policy: WebViewNavigationPolicy, local: readonly string[]): boolean {
    const origins = WebViewPopUp.join(policy, local);
    const isPublic = !Object.isNull(policy.permission);
    const isFrame = request.resourceType === Resources.subFrameResource;
    return isFrame || request.resourceType === Resources.mainFrameResource ? this.check.allowsNavigation(request.url, origins, isFrame, isPublic)
      : this.check.allowsRequest(request.url, origins, isPublic);
  }

  private async connectsAsync(url: string, origins: readonly string[], isPublic: boolean, isDocument: boolean): Promise<boolean> {
    const parsed = new URL(url);
    if (!Resources.webViewSchemes.includes(parsed.protocol) && !Resources.webViewSocketSchemes.has(parsed.protocol))
      return true;
    const host = parsed.hostname.replace(Resources.webViewBracketsPattern, String.empty);
    if (this.check.isUnlimited)
      return this.check.isPastEndpointsAsync(url);
    const addresses = isIP(host) !== 0 ? [host] : await this.session.resolveHostAsync(host).catch(() => []);
    if (addresses.length === 0 && isPublic
      && !(isDocument ? this.check.allowsNavigation(url, origins, false) : this.check.allowsRequest(url, origins)))
      return false;
    return addresses.every(t => this.check.allowsConnection(url, origins, t));
  }

  private async reachesAsync(request: IWebViewRequest): Promise<boolean> {
    if (this.check.isUnlimited)
      return !this.check.isOwnEndpoint(request.url);
    const ip = request.ip ?? String.empty;
    return String.isNullOrWhitespace(ip) || this.check.allowsConnection(request.url, WebViewPopUp.join(this.readPolicy(), WebViewLocalAccess.listed(this.local.find(request))), ip)
      || await this.session.resolveProxyAsync(request.url).catch(() => Resources.directProxy) !== Resources.directProxy;
  }

  private async attachAsync(contents: IWebViewContents): Promise<boolean> {
    try {
      WebViewContentsRules.attach(contents);
      await Promise.all([...this.runOpenersScripts(contents), WebViewSmallVideo.hearAsync(contents),
        WebViewContentsRules.startAsync(contents, this.printGuard, this.privacyGuard, t => this.log(Resources.formatWebViewTakesDrops(this.name, t)))]);
      return true;
    }
    catch (error) {
      this.log(Resources.formatWebViewPopUpNotStarted(this.name, String(error)));
      this.close();
      return false;
    }
  }

  private runOpenersScripts(contents: IWebViewContents): readonly Promise<unknown>[] {
    const origin = this.window.openerOrigin;
    return [...Object.isNull(origin) ? [] : this.privacyGuard.readPageScripts(origin), this.readFilterScript()].filter(t => !Object.isNull(t))
      .map(t => contents.debugger.sendCommand(Resources.evaluateMethod, { [Resources.expressionField]: t, [Resources.silentField]: true }));
  }

  private listen(contents: IWebViewContents): void {
    WebViewContentsRules.listen(contents, () => undefined);
    contents.setWindowOpenHandler(() => WindowOpenAnswer.denied);
    contents.on(Resources.willFrameNavigateEvent, navigation => {
      if (navigation.url.startsWith(Resources.pdfViewerAddress) && !WebViewPdfViewer.allowsNavigation(navigation))
        navigation.preventDefault();
      else
        this.local.startNavigation(navigation, this.local.findNavigation(navigation, this.readPolicy()));
    });
    contents.on(Resources.beforeInputEvent, (event, input) => {
      if (!this.takesKey(event, input))
        this.noteInput(input, input.isAutoRepeat);
    });
    contents.on(Resources.blurEvent, () => this.cancelShortcut());
    contents.on(Resources.beforeMouseEvent, (_event, input) => {
      if (Resources.personPressTypes.includes(input.type))
        this.cancelShortcut();
      this.noteInput(input);
    });
    contents.on(Resources.inputEvent, (_event, input) => {
      if (!Resources.everyFrameMouseTypes.includes(input.type) && !Resources.everyFrameKeyTypes.includes(input.type))
        this.noteInput(input);
    });
    contents.on(Resources.didFrameNavigateEvent, (_event, url) => this.noteAddress(url));
    contents.on(Resources.didFailLoadEvent, (_event, code, _description, url, isMainFrame) => {
      if (isMainFrame && code !== Resources.webViewAbortedLoadCode && contents.getURL() === url)
        this.siteUse.noteFailure(url);
    });
    contents.on(Resources.didNavigateEvent, (_event, url) => {
      this.cancelShortcut();
      this.siteUse.noteDocument(contents, url ?? contents.getURL());
      this.local.noteShown(url ?? contents.getURL());
      this.privacyGuard.noteNavigation(contents);
      this.window.showOrigin();
    });
    contents.on(Resources.didNavigateInPageEvent, (_event, url) => {
      this.noteAddress(url);
      this.window.showOrigin(this.shortcutWait.hint);
    });
    contents.on(Resources.didStopLoadingEvent, () => {
      if (!contents.isLoading())
        this.local.endLoad();
      void this.privacyGuard.noteStopAsync(contents, false);
    });
    contents.on(Resources.renderProcessGoneEvent, () => this.closeAfterEvent());
    contents.on(Resources.destroyedEvent, () => this.end());
    contents.debugger.on(Resources.messageEvent, (_event, method, params, sessionId) => {
      if (!this.isClosed && !this.securityKey.receive(contents, method, params, sessionId) && !this.smallVideo.receive(contents, method, params, sessionId))
        this.frameSessions.receive(contents, method, params, contents.getURL(), sessionId);
    });
    contents.debugger.on(Resources.detachEvent, () => this.closeAfterEvent());
    this.window.on(Resources.closedEvent, () => this.end());
    this.window.showOrigin();
  }

  private noteInput(input: IWebViewInputEvent, isHeld: boolean = false): void {
    this.siteUse.noteTouch(input.type, true);
    if (Resources.personInputTypes.includes(input.type) && (Object.isUndefined(input.key) || !Resources.nonActivatingKeys.includes(input.key))) {
      this.securityKey.notePress();
      this.siteUse.notePress(input.type, isHeld);
    }
  }

  private takesKey(event: IPreventableEvent, input: IWebViewInput): boolean {
    if (this.shortcutWait.isPending) {
      this.heldKeys.push(input);
      event.preventDefault();
      return true;
    }
    if (this.shortcutWait.takes(input, this.pressSecond)) {
      event.preventDefault();
      return true;
    }
    if (!Resources.keyDownInputs.includes(input.type))
      return false;
    const stroke: IKeyStroke = { key: input.key, code: input.code, ctrlKey: input.control, altKey: input.alt, shiftKey: input.shift, metaKey: input.meta };
    const replay = this.replays.findIndex(t => WebViewPopUp.isSameStroke(t, stroke));
    if (replay >= 0) {
      this.replays.splice(replay, 1);
      return false;
    }
    const shortcut = this.isShortcut(stroke);
    if (!shortcut)
      return false;
    event.preventDefault();
    if (input.isAutoRepeat)
      return true;
    if (Object.isString(shortcut))
      this.shortcutWait.start(input);
    this.pressShortcut(stroke, (hasRun, waiting) => {
      if (Object.isString(shortcut) && !this.shortcutWait.awaits(input))
        return;
      this.replayUnlessRun(input, hasRun);
      if (Object.isString(shortcut)) {
        this.shortcutWait.answer(input, waiting === true ? shortcut : undefined);
        for (const held of this.heldKeys.splice(0))
          if (!this.shortcutWait.takes(held, this.pressSecond))
            this.replayUnlessRun(held, false);
      }
    });
    return true;
  }

  private cancelShortcut(): void {
    this.heldKeys.length = 0;
    this.shortcutWait.cancel();
  }

  private replayUnlessRun(input: IWebViewInput, hasRun: boolean): void {
    const contents = this.window.contents;
    if (hasRun || this.isClosed || contents.isDestroyed())
      return;
    if (Resources.keyDownInputs.includes(input.type))
      this.replays.push({ key: input.key, code: String.empty, ctrlKey: input.control, altKey: input.alt, shiftKey: input.shift, metaKey: input.meta });
    for (const event of WebViewKeyInput.fromInput(input, this.platform))
      contents.sendInputEvent(event);
  }

  private end(): void {
    if (this.isClosed)
      return;
    this.isClosed = true;
    this.cancelShortcut();
    this.redirects.clear();
    this.local.clear();
    this.privacyGuard.reset();
    this.printGuard.reset();
    this.smallVideo.reset();
    this.securityKey.end(this.window.contents);
    this.siteUse.forgetDocument();
    this.filter.end();
    this.closed();
  }

  private static join(policy: WebViewNavigationPolicy, local: readonly string[]): readonly string[] {
    return Object.isNull(policy.permission) ? policy.origins : [...policy.origins, ...local];
  }

  private static isSameStroke(replayed: IKeyStroke, pressed: IKeyStroke): boolean {
    return replayed.key === pressed.key && replayed.ctrlKey === pressed.ctrlKey && replayed.altKey === pressed.altKey && replayed.shiftKey === pressed.shiftKey && replayed.metaKey === pressed.metaKey;
  }
}
