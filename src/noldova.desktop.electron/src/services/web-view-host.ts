/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException, type JsonObject, JsonReader } from "@noldova/context.json";
import {
  KeyChord,
  WebViewAction,
  WebViewAnswered,
  WebViewDataKind, WebViewDownloadPermit,
  WebViewDownloadRules,
  WebViewDownloads,
  WebViewEvent,
  WebViewEventKind,
  WebViewEvents,
  WebViewFailure,
  WebViewFailureKind,
  WebViewHistoryRules, WebViewInfo,
  WebViewNavigation,
  WebViewNavigationKind,
  WebViewPane,
  WebViewPermissionAnswer,
  WebViewPrivacy,
  WebViewSitePermission,
  WebViewHistoryKeys,
  WebViewSleepAnswer,
  WebViewZooms,
  type IKeyStroke,
  type WebViewCommand,
  type WebViewDeclaration,
  WebViewPermission,
  type WebViewToolsDock
} from "@noldova/desktop.protocol";
import type { KeyringNoticeKind } from "../enums/keyring-notice-kind.js";
import type { ScrollPhase } from "../enums/scroll-phase.js";
import { WebViewBoxOutcome } from "../enums/web-view-box-outcome.js";
import { WebViewDownloadVerdict } from "../enums/web-view-download-verdict.js";
import { ProfileNotClearedException } from "../exceptions/profile-not-cleared.exception.js";
import type { IBrowserLink } from "../interfaces/i-browser-link.js";
import type { ICarriedPane } from "../interfaces/i-carried-pane.js";
import type { IDisplayHost } from "../interfaces/i-display-host.js";
import type { ISpellCheckHost } from "../interfaces/i-spell-check-host.js";
import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { IWebViewEngine } from "../interfaces/i-web-view-engine.js";
import type { IWebViewFilterCaller } from "../interfaces/i-web-view-filter-caller.js";
import type { IWebViewHeadersAnswer } from "../interfaces/i-web-view-headers-answer.js";
import type { IPopUpWindow } from "../interfaces/i-pop-up-window.js";
import type { IWebViewInput } from "../interfaces/i-web-view-input.js";
import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import type { IWebViewRedirect } from "../interfaces/i-web-view-redirect.js";
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import type { IWebViewRequestJudge } from "../interfaces/i-web-view-request-judge.js";
import type { IWebViewResponseAnswer } from "../interfaces/i-web-view-response-answer.js";
import type { IWebViewSession } from "../interfaces/i-web-view-session.js";
import type { IWebViewStorageReader } from "../interfaces/i-web-view-storage.reader.js";
import { CaughtFailure } from "../models/caught-failure.js";
import { DeveloperToolsLook } from "../models/developer-tools-look.js";
import { DeveloperToolsPlace } from "../models/developer-tools-place.js";
import { LayerPlace } from "../models/layer-place.js";
import { ShortcutPress } from "../models/shortcut-press.js";
import { WebViewFileRequest } from "../models/web-view-file-request.js";
import { WebViewFindRequest } from "../models/web-view-find-request.js";
import type { WebViewKeptForm } from "../models/web-view-kept-form.js";
import { WebViewOpening } from "../models/web-view-opening.js";
import type { WebViewPoint } from "../models/web-view-point.js";
import { WebViewProfile } from "../models/web-view-profile.js";
import { WebViewPageLead } from "../models/web-view-page-lead.js";
import { WebViewRefusedPage } from "../models/web-view-refused-page.js";
import { WebViewSessionKey } from "../models/web-view-session-key.js";
import { WebViewSessionRemoval } from "../models/web-view-session-removal.js";
import { WebViewUnboundPage } from "../models/web-view-unbound-page.js";
import type { WindowAppearance } from "../models/window-appearance.js";
import { Resources } from "../resources.js";
import { LaunchFile } from "./launch-file.js";
import type { DeveloperToolsPlaceStore } from "./developer-tools-place-store.js";
import { MovingViews } from "./moving-views.js";
import { OpenWebView } from "./open-web-view.js";
import { SavedPageBatch } from "./saved-page-batch.js";
import type { SiteGate } from "./site-gate.js";
import { WebViewAppLinkShell } from "./web-view-app-link-shell.js";
import { WebViewCacheGuard } from "./web-view-cache-guard.js";
import { WebViewCacheSign } from "./web-view-cache-sign.js";
import { WebViewCertificateBook } from "./web-view-certificate-book.js";
import { WebViewClosedSessions } from "./web-view-closed-sessions.js";
import { WebViewHistoryClears } from "./web-view-history-clears.js";
import { WebViewDeveloperTools } from "./web-view-developer-tools.js";
import type { WebViewDownloadRegistry } from "./web-view-download-registry.js";
import { WebViewEventBacklog } from "./web-view-event-backlog.js";
import { WebViewFiltering } from "./web-view-filtering.js";
import { WebViewOriginCheck } from "./web-view-origin-check.js";
import { WebViewPermissionBook } from "./web-view-permission-book.js";
import { WebViewPermissionNames } from "./web-view-permission-names.js";
import { WebViewPopUp } from "./web-view-pop-up.js";
import { WebViewPopUpFilter } from "./web-view-pop-up-filter.js";
import { WebViewPressOrder } from "./web-view-press-order.js";
import { WebViewPrintGuard } from "./web-view-print-guard.js";
import { WebViewPrivacyGuard } from "./web-view-privacy-guard.js";
import { WebViewPrivacyHeaders } from "./web-view-privacy-headers.js";
import type { WebViewProfiles } from "./web-view-profiles.js";
import { WebViewServiceWorkerScripts } from "./web-view-service-worker-scripts.js";
import { WebViewSessionKeeper } from "./web-view-session-keeper.js";
import { WebViewSessionRecord } from "./web-view-session-record.js";
import type { WebViewSessionStore } from "./web-view-session-store.js";
import { WebViewSiteUse } from "./web-view-site-use.js";
import { WebViewSite } from "./web-view-site.js";
import { WebViewSmallVideo } from "./web-view-small-video.js";
import { WebViewSmallWindow } from "./web-view-small-window.js";
import { WebViewSoundBook } from "./web-view-sound-book.js";
import { WebViewSoundRule } from "./web-view-sound-rule.js";
import { WebViewSound } from "./web-view-sound.js";
import { WebViewStoredSites } from "./web-view-stored-sites.js";
import { WebViewUserAgent } from "./web-view-user-agent.js";
import { WebViewWorkerRequests } from "./web-view-worker-requests.js";

export class WebViewHost {
  private static readonly MOVES: readonly WebViewAction[] = [WebViewAction.Back, WebViewAction.Forward, WebViewAction.Reload, WebViewAction.Stop];
  private static readonly SITE_ACTIONS: readonly WebViewAction[] = [WebViewAction.Navigate, WebViewAction.Send, ...WebViewHost.MOVES];
  private static readonly DOWNLOADS: readonly WebViewDownloads[] = Object.values(WebViewDownloads);
  private static readonly DATA_KINDS: readonly WebViewDataKind[] = Object.values(WebViewDataKind);
  private static readonly PERMITS: readonly WebViewDownloadPermit[] = Object.values(WebViewDownloadPermit);
  private static readonly ANSWERS: readonly WebViewPermissionAnswer[] = Object.values(WebViewPermissionAnswer);
  private static readonly RUNTIME_EVENTS: readonly WebViewEventKind[] = [WebViewEventKind.Protocol, WebViewEventKind.PageUsed];
  private static readonly WINDOW_EVENTS: readonly WebViewEventKind[] = [WebViewEventKind.Key, WebViewEventKind.WatchedKey, WebViewEventKind.History, WebViewEventKind.Zoom, WebViewEventKind.Found, WebViewEventKind.Favicon,
    WebViewEventKind.Controlled, WebViewEventKind.ContextMenu, WebViewEventKind.PopUpRefused, WebViewEventKind.PermissionRequested, WebViewEventKind.PermissionSettled,
    WebViewEventKind.PermissionUsed, WebViewEventKind.DevicesEnded, WebViewEventKind.AppLinkRequested, WebViewEventKind.AppLinkSettled, WebViewEventKind.SignInRequested, WebViewEventKind.SignInSettled, WebViewEventKind.SoundChanged, WebViewEventKind.FilesGiven, WebViewEventKind.DeveloperTools, WebViewEventKind.SecurityKeyRequested,
    WebViewEventKind.SecurityKeySettled];

  private readonly engine: IWebViewEngine;
  private readonly check: WebViewOriginCheck;
  private readonly readDeclarationsAsync: () => Promise<ReadonlyMap<string, WebViewDeclaration>>;
  private readonly platform: string;
  private readonly sendToWindow: (windowId: number, event: WebViewEvent) => void;
  private readonly cancelShortcut: (windowId: number) => void;
  private readonly pressShortcut: (windowId: number, stroke: IKeyStroke, press: number, isInPopUp: boolean, isPairPress: boolean) => void;
  private readonly sendInput: (windowId: number, input: JsonObject) => void;
  private readonly isConnected: () => boolean;
  private readonly deliver: (events: WebViewEvents) => void;
  private readonly log: (text: string) => void;
  private readonly readAppearance: (windowId: number) => WindowAppearance | null | undefined;
  private readonly fillScreen: (windowId: number, isFullScreen: boolean) => void;
  private readonly readWindowPlace: (windowId: number) => WebViewPoint | undefined;
  private readonly downloads: WebViewDownloadRegistry;
  private readonly filterCaller: IWebViewFilterCaller;
  private readonly followSpelling: (session: ISpellCheckHost) => void;
  private readonly store: WebViewSessionStore;
  private readonly readWindowKey: (windowId: number) => string | undefined;
  private readonly askForFilesAsync: (windowId: number, request: WebViewFileRequest) => Promise<readonly string[]>;
  private readonly sites: SiteGate;
  private readonly profiles: WebViewProfiles;
  private readonly noteSite: (isTemporary: boolean, show: (kind: KeyringNoticeKind) => boolean) => void;
  private readonly toolsPlace: DeveloperToolsPlaceStore;
  private readonly displays: IDisplayHost;
  private hasReportedWrongProfile = false;
  private readonly offeredFiles = new Set<SavedPageBatch>();
  private readonly localModule: string | null;
  private readonly browserModule: string | null;
  private readonly findCommand: (windowId: number, stroke: IKeyStroke) => string | null;
  private readonly noteFocus: (windowId: number) => void;
  private readonly inspectable: WeakSet<OpenWebView> = new WeakSet();
  private readonly tools: Map<OpenWebView, WebViewDeveloperTools> = new Map();
  private readonly looks: Map<number, DeveloperToolsLook> = new Map();
  private readonly views: Map<string, OpenWebView> = new Map();
  private readonly kept: OpenWebView[] = [];
  private readonly expected: OpenWebView[] = [];
  private readonly closedContents: Set<number> = new Set();
  private readonly popUps: Map<number, WebViewPopUp> = new Map();
  private readonly storageReaders: Set<IWebViewStorageReader> = new Set();
  private readonly caches: Map<string, WebViewCacheGuard> = new Map();
  private readonly certificateBooks: Map<string, WebViewCertificateBook> = new Map();
  private readonly permissionBooks: Map<string, WebViewPermissionBook> = new Map();
  private readonly soundBooks: Map<string, WebViewSoundBook> = new Map();
  private readonly appShell: WebViewAppLinkShell | null;
  private readonly privacies: Map<string, WebViewPrivacy> = new Map();
  private readonly shortcuts: Map<number, readonly KeyChord[]> = new Map();
  private readonly pressOrders: Map<number, WebViewPressOrder> = new Map();
  private readonly windowCloses: Map<number, number> = new Map();
  private readonly lastFullScreens: Map<number, OpenWebView> = new Map();
  private readonly networkClosing: Map<string, Promise<boolean>> = new Map();
  private readonly networkRevocations: Map<string, ReadonlySet<string>> = new Map();
  private readonly profileClears: Map<string, number> = new Map();
  private readonly openings: Set<WebViewOpening> = new Set();
  private readonly closed: WebViewClosedSessions = new WebViewClosedSessions();
  private readonly keepsClosed: WeakSet<OpenWebView> = new WeakSet();
  private readonly shortcutPresses: Map<string, ShortcutPress> = new Map();
  private readonly backlog: WebViewEventBacklog = new WebViewEventBacklog(Resources.webViewBacklogLimit);
  private nextId: number = 0;
  private lastPress: number = 0;
  private isFlushing: boolean = false;
  private claimed: OpenWebView | null = null;
  private attaching: OpenWebView | null = null;
  private readonly unbound: Map<OpenWebView, WebViewUnboundPage> = new Map();
  private readonly workerRequests: WebViewWorkerRequests = new WebViewWorkerRequests();
  private readonly serviceWorkerScripts: WebViewServiceWorkerScripts = new WebViewServiceWorkerScripts();
  private readonly smallWindow: WebViewSmallWindow = new WebViewSmallWindow(() => this.engine.now());

  public readonly clears: WebViewHistoryClears = new WebViewHistoryClears();

  public constructor(
    engine: IWebViewEngine,
    check: WebViewOriginCheck,
    readDeclarationsAsync: () => Promise<ReadonlyMap<string, WebViewDeclaration>>,
    platform: string,
    sendToWindow: (windowId: number, event: WebViewEvent) => void,
    pressShortcut: (windowId: number, stroke: IKeyStroke, press: number, isInPopUp: boolean, isPairPress: boolean) => void,
    sendInput: (windowId: number, input: JsonObject) => void,
    isConnected: () => boolean,
    deliver: (events: WebViewEvents) => void,
    log: (text: string) => void,
    readAppearance: (windowId: number) => WindowAppearance | null | undefined,
    fillScreen: (windowId: number, isFullScreen: boolean) => void,
    readWindowPlace: (windowId: number) => WebViewPoint | undefined,
    downloads: WebViewDownloadRegistry,
    filterCaller: IWebViewFilterCaller,
    followSpelling: (session: ISpellCheckHost) => void,
    store: WebViewSessionStore,
    readWindowKey: (windowId: number) => string | undefined,
    askForFilesAsync: (windowId: number, request: WebViewFileRequest) => Promise<readonly string[]>,
    sites: SiteGate,
    profiles: WebViewProfiles,
    noteSite: (isTemporary: boolean, show: (kind: KeyringNoticeKind) => boolean) => void,
    toolsPlace: DeveloperToolsPlaceStore,
    displays: IDisplayHost,
    localModule: string | null,
    findCommand: (windowId: number, stroke: IKeyStroke) => string | null,
    noteFocus: (windowId: number) => void,
    cancelShortcut: (windowId: number) => void,
    browserModule: string | null = localModule) {
    this.browserModule = browserModule;
    this.cancelShortcut = cancelShortcut;
    this.engine = engine;
    this.check = check;
    this.readDeclarationsAsync = readDeclarationsAsync;
    this.platform = platform;
    this.sendToWindow = sendToWindow;
    this.pressShortcut = pressShortcut;
    this.sendInput = sendInput;
    this.isConnected = isConnected;
    this.deliver = deliver;
    this.log = log;
    this.appShell = Object.isUndefined(engine.apps) ? null : new WebViewAppLinkShell(engine.apps, platform, log);
    this.readAppearance = readAppearance;
    this.fillScreen = fillScreen;
    this.readWindowPlace = readWindowPlace;
    this.downloads = downloads;
    this.filterCaller = filterCaller;
    this.followSpelling = followSpelling;
    this.store = store;
    this.readWindowKey = readWindowKey;
    this.askForFilesAsync = askForFilesAsync;
    this.sites = sites;
    this.profiles = profiles;
    this.noteSite = noteSite;
    this.toolsPlace = toolsPlace;
    this.displays = displays;
    this.localModule = localModule;
    this.findCommand = findCommand;
    this.noteFocus = noteFocus;
    engine.watchAttach((windowId, partition) => this.isAttachable(windowId, partition), log,
      (windowId, partition, view) => this.claim(windowId, partition, view), (windowId, contents) => this.restore(windowId, contents),
      (windowId, partition, view) => this.startsSound(windowId, partition, view));
  }

  public async openAsync(windowId: number, module: unknown, pane: unknown, profileKey: unknown, name?: unknown,
    downloads: unknown = new WebViewDownloadRules().toJson(), history: unknown = new WebViewHistoryRules().toJson(), allowInspect: unknown = false): Promise<JsonObject | null> {
    const rules = WebViewHost.read(() => WebViewDownloadRules.fromJson(downloads));
    const kept = WebViewHost.read(() => WebViewHistoryRules.fromJson(history));
    if (!Object.isString(module) || !Object.isString(profileKey) || Object.isNull(rules) || Object.isNull(kept) || !WebViewHost.isSessionKey(kept.sessionKey) || !Object.isBoolean(allowInspect))
      return null;
    const owner: string = module;
    const key: string = profileKey;
    const allowsInspect: boolean = allowInspect;
    const closes = this.closesOf(windowId);
    const declaration = (await this.readDeclarationsAsync()).get(owner);
    if (Object.isUndefined(declaration))
      return null;
    await this.downloads.keepApartAsync();
    if (!Resources.profileKeyPattern.test(key))
      return null;
    const profile = await this.profiles.readAsync(owner, key);
    const info = WebViewHost.read(() => new WebViewInfo(String(this.nextId + 1), owner, WebViewPane.fromJson(pane), key));
    if (Object.isNull(info) || !this.hasRoom(windowId, info, closes, kept.sessionKey))
      return null;
    const { partition } = profile;
    const session = this.readSession(partition);
    const userAgent = Object.isNull(declaration.browser) ? this.engine.userAgent : WebViewUserAgent.format(declaration.browser, this.platform, this.engine.engineVersion);
    session.setUserAgent(userAgent);
    if (!Object.isNull(declaration.browser))
      this.engine.setFallbackUserAgent(userAgent);
    this.nextId += 1;
    const waitAsync = (milliseconds: number, signal: AbortSignal): Promise<void> => this.engine.waitAsync(milliseconds, signal);
    const clears = this.clearsOf(profile.id);
    const permissions = this.bookOf(owner, key);
    const opening = new WebViewOpening(profile.id);
    this.openings.add(opening);
    const sounds = this.soundBookOf(owner, key);
    if (declaration.permissions.length > 0)
      await Promise.all([permissions.loadAsync(), sounds.loadAsync()]);
    const allowsFiles = owner === this.localModule && declaration.savedPageProfile === key;
    const createKeeper = await this.prepareKeeperAsync(windowId, info, session, profile.folder, kept, allowsFiles, waitAsync);
    this.openings.delete(opening);
    if (!this.hasRoom(windowId, info, closes, kept.sessionKey))
      return null;
    const keeper = createKeeper();
    const open: OpenWebView = new OpenWebView(info, windowId, partition, session, this.check, declaration, t => this.report(open, t), t => this.isShortcut(windowId, t),
      (t, answer, isSecond) => this.forwardShortcut(open, t, false, answer, isSecond), this.platform, waitAsync, () => this.engine.now(), () => this.lose(open),
      (t, details = {}) => this.sendInput(windowId, { [Resources.moduleField]: info.module, [Resources.viewField]: info.id, [Resources.kindField]: t, ...details }),
      new WebViewRefusedPage(name, () => this.readAppearance(windowId)), this.log, () => this.readWindowPlace(windowId),
      new WebViewFiltering(info.id, declaration.filter, this.filterCaller, this.log),
      allowsInspect ? async (x, y) => await this.toolsOf(open)?.inspectAsync(x, y) === true : null, keeper,
      new WebViewPrivacyGuard(info.id, () => this.privacies.get(profile.id) ?? null, waitAsync, this.log),
      new WebViewPrintGuard(info.id, randomUUID(), waitAsync, this.log, this.platform !== Resources.windowsPlatform, declaration.videoButton), t => this.startPopUp(open, session, declaration, t), this.pressOrderOf(windowId),
      t => this.askForFilesAsync(windowId, t), this.sites, permissions, t => this.askSystemAsync(t), owner === this.localModule, () => this.engine.swipesHistory?.() === true,
      this.smallWindow, this.appShell, this.certificateBookOf(owner, key, session), () => this.cancelShortcut(windowId),
      declaration.permissions.includes(WebViewPermission.Autoplay) ? new WebViewSoundRule(permissions, sounds) : null, kept.startAddress, kept.startsMuted, owner === this.browserModule);
    const instance = info.pane.instance;
    if (owner === this.localModule && !Object.isNull(instance)) {
      const batch = [...this.offeredFiles].find(t => t.windowId === windowId && t.has(instance));
      if (!Object.isUndefined(batch) && !allowsFiles && !Object.isNull(declaration.savedPageProfile) && !this.hasReportedWrongProfile) {
        this.hasReportedWrongProfile = true;
        this.log(Resources.formatSavedPageProfileMismatch(owner, declaration.savedPageProfile, key));
      }
      const file = allowsFiles ? batch?.take(instance) : undefined;
      if (!Object.isUndefined(file))
        open.offerFile(file);
    }
    if (this.clearsOf(profile.id) !== clears)
      WebViewHost.clearView(open, WebViewHost.DATA_KINDS);
    for (const removal of opening.removals)
      open.removeKept(removal);
    this.views.set(info.id, open);
    if (allowsInspect)
      this.inspectable.add(open);
    if (kept.keepsClosedHistory)
      this.keepsClosed.add(open);
    open.downloads.open(rules, () => this.downloads.cancelWaiting(info.id));
    this.report(open, WebViewHost.createEvent(open, WebViewEventKind.Opened, { [Resources.paneField]: info.pane.toJson(), [Resources.profileKeyField]: profileKey }));
    const keys = [...declaration.keys.flatMap(t => t.keysOn(this.platform)), ...declaration.history ? WebViewHistoryKeys.keysOn(this.platform) : []];
    return {
      [Resources.viewField]: info.toJson(),
      [Resources.partitionField]: partition,
      [Resources.keysField]: keys.map(t => t.text),
      ...declaration.history ? { [Resources.historyField]: true } : {}
    };
  }

  public async attachAsync(windowId: number, module: unknown, view: unknown, contentsId: unknown): Promise<JsonObject | null> {
    const open = this.find(windowId, module, view);
    if (Object.isNull(open) || !Number.isSafeInteger(contentsId))
      return null;
    if (open.isAsleep)
      return { [Resources.isAttachedField]: true };
    const guest = this.engine.findGuest(Number(contentsId));
    if (Object.isNull(guest) || guest.hostId !== windowId || guest.partition !== open.partition || this.isBoundElsewhere(open, guest.contents.id))
      return null;
    return await this.bindAsync(open, guest.contents) && this.views.get(open.info.id) === open ? { [Resources.isAttachedField]: true } : null;
  }

  public async keepAsync(windowId: number, views: unknown): Promise<boolean[]> {
    const listed: readonly unknown[] = Array.isArray(views) ? views : [];
    const opens = listed.map(t => this.findListed(windowId, t));
    for (const open of opens.filter(t => !Object.isNull(t))) {
      this.forget(open);
      this.kept.push(open);
    }
    return await Promise.all(opens.map(t => Object.isNull(t) ? false : this.keepOneAsync(t)));
  }

  public expect(windowId: number, module: unknown, view: unknown): boolean {
    const open = this.find(windowId, module, view);
    if (Object.isNull(open) || !this.kept.includes(open))
      return false;
    this.forget(open);
    this.expected.push(open);
    return true;
  }

  public deliverLinks(windowId: number, links: readonly IBrowserLink[]): IBrowserLink[] {
    const batch = this.createBatch(windowId, links);
    return links.map(t => batch?.offer(t) ?? t);
  }

  public deliverLink(windowId: number, link: IBrowserLink): IBrowserLink {
    return this.createBatch(windowId, [link])?.offer(link) ?? link;
  }

  private createBatch(windowId: number, links: readonly IBrowserLink[]): SavedPageBatch | null {
    if (!links.some(t => t.address.startsWith(Resources.fileProtocol)))
      return null;
    const batch: SavedPageBatch = new SavedPageBatch(windowId, (ms, signal) => this.engine.waitAsync(ms, signal), () => this.offeredFiles.delete(batch));
    this.offeredFiles.add(batch);
    return batch;
  }

  public async navigateAsync(windowId: number, module: unknown, view: unknown, url: unknown, isOpening: unknown = false, countsAsPress: unknown = false,
    keepsAsking: unknown = false, opensLocal: unknown = false, pageOrigin: unknown = undefined, form: unknown = undefined,
    isTyped: unknown = false, linkPress: unknown = undefined): Promise<JsonObject | null> {
    const open = this.find(windowId, module, view);
    if (Object.isNull(open) || !Object.isString(url))
      return null;
    const isLed = Object.isNull(pageOrigin) || Object.isString(pageOrigin);
    const proof = Object.isString(linkPress) ? this.takeWindowLink(open, linkPress, url, isLed ? pageOrigin : null) : null;
    const link = !Object.isNull(proof) && isLed && isOpening === false && countsAsPress === true && keepsAsking === false && Object.isUndefined(form)
      ? open.bindWindowLink(proof) : null;
    const kept = isLed ? this.takeForm(open, form, url) : null;
    return open.navigateAsync(kept?.loginUrl ?? url, isOpening === true, undefined, countsAsPress === true, keepsAsking === true, opensLocal === true && Object.isUndefined(linkPress),
      isLed ? new WebViewPageLead(pageOrigin, kept?.form ?? null) : null, isTyped === true && Object.isUndefined(linkPress), link);
  }

  public setDownloads(windowId: number, module: unknown, view: unknown, downloads: unknown): boolean {
    const open = this.find(windowId, module, view);
    const choice = WebViewHost.DOWNLOADS.find(t => t === downloads);
    if (Object.isNull(open) || Object.isUndefined(choice))
      return false;
    open.downloads.choose(choice);
    return true;
  }

  public answerPermission(windowId: number, module: unknown, view: unknown, question: unknown, answer: unknown): boolean {
    const open = this.find(windowId, module, view);
    const choice = WebViewHost.ANSWERS.find(t => t === answer);
    return !Object.isNull(open) && !Object.isUndefined(choice) && open.permissions.answer(String(question), choice);
  }

  public answerSecurityKey(windowId: number, module: unknown, view: unknown, request: unknown, account: unknown): boolean {
    const open = this.find(windowId, module, view);
    return !Object.isNull(open) && (Object.isNull(account) || Object.isString(account)) && open.securityKey.answer(String(request), account);
  }

  public openUntrusted(windowId: number, module: unknown, view: unknown, question: unknown): boolean {
    return this.find(windowId, module, view)?.openUntrusted(String(question)) === true;
  }

  public async readPermissionsAsync(module: unknown, profileKey: unknown): Promise<JsonObject[] | null> {
    const book = await this.findBookAsync(module, profileKey);
    return Object.isNull(book) ? null : book.all.map(t => t.toJson());
  }

  public async setPermissionAsync(module: unknown, profileKey: unknown, choice: unknown): Promise<boolean> {
    const book = await this.findBookAsync(module, profileKey);
    const chosen = WebViewHost.read(() => WebViewSitePermission.fromJson(choice));
    if (Object.isNull(book) || Object.isNull(chosen) || !WebViewOriginCheck.isSiteOrigin(chosen.origin))
      return false;
    const saved = book.setAsync([chosen]);
    if (chosen.permission === WebViewPermission.Autoplay)
      this.followSoundRule(String(module), String(profileKey), chosen.origin);
    return saved;
  }

  public async clearPermissionsAsync(module: unknown, profileKey: unknown, origin: unknown): Promise<boolean> {
    const book = await this.findBookAsync(module, profileKey);
    if (Object.isNull(book) || !Object.isString(module) || !Object.isString(profileKey) || !(Object.isNull(origin) || Object.isString(origin)))
      return false;
    const clears = await Promise.all([this.forgetCertificatesAsync(module, profileKey, origin), this.clearChoicesAsync(module, profileKey, origin)]);
    return !clears.includes(false);
  }

  public answerAppLinkAsync(windowId: number, module: unknown, view: unknown, question: unknown, isOpened: unknown): Promise<boolean> {
    const links = this.find(windowId, module, view)?.appLinks ?? null;
    return Object.isNull(links) || !Object.isBoolean(isOpened) ? Promise.resolve(false) : links.answerAsync(String(question), isOpened);
  }

  public answerSignIn(windowId: number, module: unknown, view: unknown, question: unknown, name: unknown, password: unknown): boolean {
    const signIns = this.find(windowId, module, view)?.signIns ?? null;
    if (Object.isNull(signIns) || !(Object.isNull(name) || Object.isString(name)) || !(Object.isNull(password) || Object.isString(password)))
      return false;
    return Object.isNull(name) ? signIns.cancel(String(question)) : signIns.enter(String(question), name, password ?? String.empty);
  }

  public mute(windowId: number, module: unknown, view: unknown, isMuted: unknown): boolean {
    const open = this.find(windowId, module, view);
    if (Object.isNull(open) || !Object.isBoolean(isMuted))
      return false;
    open.mute.set(isMuted);
    return true;
  }

  public async chooseBrowserFileAsync(windowId: number, module: unknown, view: unknown, explainAsync: () => Promise<void>): Promise<IBrowserLink | null> {
    const open = this.find(windowId, module, view);
    if (Object.isNull(open) || open.info.module !== this.localModule || !open.canChooseFile)
      return null;
    const closes = this.closesOf(windowId);
    const types = [...Resources.savedPageTypes.keys()].join(Resources.featureSeparator);
    const [picked] = await this.askForFilesAsync(windowId, new WebViewFileRequest(types, false, false, String.empty, true));
    if (Object.isUndefined(picked) || this.closesOf(windowId) !== closes)
      return null;
    const address = LaunchFile.addressOf(picked);
    if (Object.isNull(address)) {
      await explainAsync();
      return null;
    }
    return this.deliverLink(windowId, { address, isStartup: false });
  }

  public async actAsync(windowId: number, module: unknown, view: unknown, action: unknown): Promise<JsonObject | null> {
    const open = this.find(windowId, module, view);
    if (action === WebViewAction.LeaveFullScreen) {
      open?.leaveFullScreen();
      return Object.isNull(open) ? null : new WebViewNavigation(WebViewNavigationKind.Started).toJson();
    }
    const move = WebViewHost.MOVES.find(t => t === action);
    return Object.isNull(open) || Object.isUndefined(move) ? null : open.actAsync(move, open.personPolicy, true);
  }

  public async actOnMenuAsync(windowId: number, module: unknown, view: unknown, number: unknown, action: unknown, suggestion: unknown): Promise<boolean> {
    return await this.find(windowId, module, view)?.actOnMenuAsync(number, action, suggestion) ?? false;
  }

  public async leaveMenuAsync(windowId: number, module: unknown, view: unknown, number: unknown): Promise<boolean> {
    return await this.find(windowId, module, view)?.leaveMenuAsync(number) ?? false;
  }

  public async openDeveloperToolsAsync(windowId: number, module: unknown, view: unknown, dock?: unknown): Promise<boolean> {
    const open = this.find(windowId, module, view);
    return !Object.isNull(open) && this.inspectable.has(open) && await this.toolsOf(open)?.openAsync(DeveloperToolsPlace.readDock(dock)) === true;
  }

  public placeDeveloperTools(windowId: number, module: unknown, view: unknown, place: unknown, isAway: unknown): boolean {
    const open = this.find(windowId, module, view);
    const tools = Object.isNull(open) ? undefined : this.tools.get(open);
    const read = Object.isNull(place) ? null : WebViewHost.read(() => LayerPlace.fromJson(place));
    if (Object.isUndefined(tools) || Object.isNull(read) && !Object.isNull(place))
      return false;
    tools.place(read?.bounds ?? null, isAway === true, read?.hasKeyboard ?? false);
    return true;
  }

  public async showDeveloperToolsPartAsync(windowId: number, module: unknown, view: unknown, part: unknown): Promise<boolean> {
    const open = this.find(windowId, module, view);
    const tools = Object.isNull(open) ? undefined : this.tools.get(open);
    const read = Object.isNull(part) ? null : WebViewHost.read(() => LayerPlace.fromJson(part));
    if (Object.isUndefined(tools) || Object.isNull(read) && !Object.isNull(part))
      return false;
    return await tools.showPartAsync(read?.bounds ?? null);
  }

  public async captureDeveloperToolsAsync(windowId: number, module: unknown, view: unknown): Promise<string | null> {
    const open = this.find(windowId, module, view);
    return Object.isNull(open) ? null : await this.tools.get(open)?.captureAsync() ?? null;
  }

  public keepDeveloperToolsShare(dock: unknown, share: unknown): void {
    const place = DeveloperToolsPlace.readDock(dock);
    if (!Object.isNull(place) && Object.isNumber(share) && Number.isFinite(share))
      void this.toolsPlace.changeAsync(t => t.withShare(place, share));
  }

  public closeDeveloperTools(windowId: number, module: unknown, view: unknown): boolean {
    const open = this.find(windowId, module, view);
    if (Object.isNull(open))
      return false;
    this.tools.get(open)?.close();
    return true;
  }

  public paste(windowId: number, module: unknown, view: unknown): boolean {
    return this.find(windowId, module, view)?.paste() ?? false;
  }

  public setDeveloperToolsLook(windowId: number, look: unknown): boolean {
    try {
      this.looks.set(windowId, DeveloperToolsLook.fromJson(look));
    }
    catch (error) {
      this.log(Resources.formatDeveloperToolsLookInvalid(windowId, CaughtFailure.expect(error, JsonException).message));
      return false;
    }
    for (const [open, tools] of this.tools)
      if (open.windowId === windowId)
        tools.applyLook();
    return true;
  }

  public zoom(windowId: number, module: unknown, view: unknown, change: unknown): number | null {
    const open = this.find(windowId, module, view);
    if (Object.isNull(open))
      return null;
    if (Object.isNull(change))
      return open.zoom;
    if (change === Resources.zoomInDirection || change === Resources.zoomOutDirection)
      return open.stepZoom(change === Resources.zoomInDirection ? 1 : -1);
    if (Object.isPlainObject(change)) {
      const zooms = WebViewHost.readZooms(change);
      return Object.isNull(zooms) ? null : open.useZooms(zooms);
    }
    return Number.isFinite(change) ? open.setZoom(Number(change)) : null;
  }

  public async findAsync(windowId: number, module: unknown, view: unknown, request: unknown): Promise<JsonObject | null> {
    const open = this.find(windowId, module, view);
    if (Object.isNull(open))
      return null;
    if (request === Resources.webViewFindNext || request === Resources.webViewFindPrevious)
      return open.stepFindAsync(request === Resources.webViewFindNext);
    const find = WebViewHost.read(() => {
      const reader = JsonReader.fromValue(request);
      return new WebViewFindRequest(reader.readString(Resources.textField), reader.readBoolean(Resources.matchCaseField));
    });
    return Object.isNull(find) ? null : open.findAsync(find.text, find.matchCase);
  }

  public close(windowId: number, module: unknown, view: unknown, keepsSession: unknown = false): boolean {
    const open = this.find(windowId, module, view);
    if (Object.isNull(open))
      return false;
    if (keepsSession !== true) {
      if (this.keepsClosed.has(open))
        this.closed.keep(open.info, open.copyLastSession());
      open.dropSession();
    }
    this.end(open);
    return true;
  }

  public async sleepAsync(windowId: number, module: unknown, view: unknown, isOnlyAsked: unknown): Promise<string | null> {
    const open = this.find(windowId, module, view);
    if (Object.isNull(open))
      return null;
    const asks = (): boolean => this.downloads.isWaiting(open.info.id);
    const answer = isOnlyAsked === true ? await open.findAwakeReasonAsync(asks) ?? WebViewSleepAnswer.Asleep : await open.sleepAsync(asks);
    if (this.find(windowId, module, view) !== open)
      return null;
    if (answer === WebViewSleepAnswer.Asleep && isOnlyAsked !== true)
      this.end(open);
    return answer;
  }

  public async findMoveLossesAsync(windowId: number, module: unknown, view: unknown): Promise<readonly string[] | null> {
    return await this.find(windowId, module, view)?.findMoveLossesAsync() ?? null;
  }

  public holdForMove(windowId: number, panes: readonly ICarriedPane[]): MovingViews {
    return new MovingViews(panes, () => [...this.views.values()].filter(t => t.windowId === windowId && panes.some(u => t.info.pane.equals(u.pane))));
  }

  public checkPage(windowId: number, module: unknown, view: unknown, isLast: unknown): boolean | number {
    const open = this.find(windowId, module, view);
    if (Object.isNull(open))
      return false;
    const page = this.unbound.get(open);
    if (!Object.isUndefined(page) && page.checkOverdue()) {
      this.log(Resources.formatWebViewConnectedLate(open.info.module, open.info.id));
      void this.bindAsync(open, page.contents);
    }
    if (!Object.isNull(open.contentsId))
      return open.contentsId;
    if (!Object.isUndefined(page))
      return false;
    if (isLast !== true)
      return true;
    this.log(Resources.formatWebViewWithoutPage(open.info.module, open.info.id));
    this.end(open);
    return false;
  }

  public keepPanes(windowId: number, panes: unknown): boolean {
    const window = this.readWindowKey(windowId);
    const listed: readonly unknown[] | null = Array.isArray(panes) ? panes : null;
    const kept = Object.isNull(listed) ? null : WebViewHost.read(() => listed.map(t => WebViewPane.fromJson(t)));
    if (Object.isUndefined(window) || Object.isNull(kept))
      return false;
    this.store.keepPanes(window, kept);
    return true;
  }

  public saveSessions(windowId: number | null = null): void {
    for (const open of this.views.values())
      if (Object.isNull(windowId) || open.windowId === windowId)
        open.saveSession();
  }

  public settleCaches(then: () => void): void {
    if (this.caches.size === 0) {
      then();
      return;
    }
    const limit = new AbortController();
    const waited = this.engine.waitAsync(Resources.cacheStopLimit, limit.signal).catch(() => undefined);
    void Promise.race([Promise.allSettled([...this.caches.values()].map(t => t.stopAsync())), waited]).then(() => {
      limit.abort();
      then();
    });
  }

  public releaseFocus(windowId: number, module: unknown, view: unknown): boolean {
    const open = this.find(windowId, module, view);
    open?.releaseFocus();
    return !Object.isNull(open);
  }

  public press(windowId: number, module: unknown, view: unknown, press: unknown): boolean {
    const open = this.find(windowId, module, view);
    const event = WebViewHost.read(() => WebViewHost.readPress(press));
    if (Object.isNull(open) || Object.isNull(event))
      return false;
    open.deliverPress(event);
    return true;
  }

  public noteWindowPress(windowId: number, input: IWebViewPointerEvent, askAsync: () => Promise<unknown>): void {
    if ([...this.views.values()].some(t => t.windowId === windowId))
      this.pressOrders.get(windowId)?.noteWindow(input, askAsync);
  }

  public now(): number {
    return this.engine.now();
  }

  public notePassedPress(windowId: number, event: IWebViewMouseEvent): void {
    this.pressOrders.get(windowId)?.notePassed(event);
  }

  public keysOf(windowId: number): IWebViewMouseEvent["modifiers"] {
    return this.pressOrderOf(windowId).heardKeys;
  }

  public noteWindowKey(windowId: number, input: IWebViewInput): void {
    this.pressOrderOf(windowId).noteKey(input);
  }

  public noteWindowScroll(windowId: number, type: string): void {
    for (const open of this.views.values())
      if (open.windowId === windowId)
        open.noteWindowScroll(type);
  }

  public hearScrollPhases(): void {
    this.engine.watchScrollPhases?.(t => this.noteScrollPhase(t), this.log);
  }

  public noteScrollPhase(phase: ScrollPhase): void {
    for (const open of this.views.values())
      open.noteScrollPhase(phase);
  }

  public forgetWindowKeys(windowId: number): void {
    this.pressOrders.get(windowId)?.forgetKeys();
  }

  public answerBox(windowId: number, module: unknown, view: unknown, answer: unknown): boolean {
    const open = this.find(windowId, module, view);
    return !Object.isNull(open) && WebViewHost.read(() => {
      const reader = JsonReader.fromValue(answer);
      return open.answerBox(reader.readInteger(Resources.idField), reader.readOneOf(Resources.outcomeField, Object.values(WebViewBoxOutcome)),
        reader.readString(Resources.textField), reader.readBoolean(Resources.stopsField));
    }) === true;
  }

  public watchDismissal(windowId: number, module: unknown, view: unknown, watch: unknown): boolean {
    const open = this.find(windowId, module, view);
    if (Object.isNull(open) || (!Object.isNull(watch) && !Number.isSafeInteger(watch)))
      return false;
    open.watchDismissal(Object.isNull(watch) ? null : Number(watch));
    return true;
  }

  public watchLink(windowId: number, module: unknown, view: unknown, isWatched: unknown): boolean {
    const open = this.find(windowId, module, view);
    if (Object.isNull(open) || !Object.isBoolean(isWatched))
      return false;
    open.watchLink(isWatched);
    return true;
  }

  public setShown(windowId: number, module: unknown, view: unknown, isShown: unknown): boolean {
    const open = this.find(windowId, module, view);
    if (Object.isNull(open) || !Object.isBoolean(isShown))
      return false;
    open.isShown = isShown;
    return true;
  }

  public setSelected(windowId: number, module: unknown, view: unknown, isSelected: unknown): boolean {
    const open = this.find(windowId, module, view);
    if (Object.isNull(open) || !Object.isBoolean(isSelected))
      return false;
    open.isSelected = isSelected;
    return true;
  }

  public setShortcuts(windowId: number, keys: unknown): boolean {
    const names = WebViewHost.readStrings(keys);
    const chords = Object.isNull(names) ? [] : names.map(t => KeyChord.findBinding(t)).filter((t): t is KeyChord => !Object.isNull(t));
    if (Object.isNull(names) || chords.length !== names.length)
      return false;
    this.shortcuts.set(windowId, chords);
    return true;
  }

  public closeFocusedPopUp(): boolean {
    const popUp = [...this.popUps.values()].find(t => t.isFocused);
    popUp?.close();
    return !Object.isUndefined(popUp);
  }

  public answerShortcut(windowId: number, press: unknown, hasRun: unknown): boolean {
    const key = Resources.formatShortcutPress(windowId, Number(press));
    const forwarded = Number.isSafeInteger(press) ? this.shortcutPresses.get(key) : undefined;
    if (Object.isUndefined(forwarded))
      return false;
    if (hasRun === Resources.shortcutClosePopUp && !Object.isUndefined(forwarded.closePopUp)) {
      this.shortcutPresses.delete(key);
      forwarded.closePopUp();
      return true;
    }
    if (!Object.isBoolean(hasRun) && hasRun !== Resources.shortcutWaiting)
      return false;
    this.shortcutPresses.delete(key);
    forwarded.answer(hasRun !== false, hasRun === Resources.shortcutWaiting);
    return true;
  }

  public leaveFullScreen(windowId: number): void {
    for (const open of this.views.values())
      if (open.windowId === windowId)
        open.leaveFullScreen();
  }

  public async whenPaintedAsync(windowId: number): Promise<void> {
    await this.lastFullScreens.get(windowId)?.whenPaintedAsync();
  }

  public dropClosed(): void {
    this.closed.clear();
  }

  public revokePublicNavigation(): void {
    for (const open of this.views.values()) {
      try {
        open.downloads.forgetPermit();
        if (open.navigationPolicy.networkSites.size === 0)
          open.revokePublicNavigation();
        else
          void this.replaceOriginsAsync(open, open.navigationPolicy.origins, false, []).catch(error => {
            this.log(Resources.formatWebViewStopFailed(open.info.id, String(error)));
          });
      }
      catch (error) {
        this.log(Resources.formatWebViewStopFailed(open.info.id, String(error)));
      }
    }
  }

  public closeWindow(windowId: number): void {
    for (const batch of this.offeredFiles)
      if (batch.windowId === windowId)
        batch.remove(null);
    for (const open of [...this.views.values()].filter(t => t.windowId === windowId))
      this.end(open);
    this.shortcuts.delete(windowId);
    this.looks.delete(windowId);
    this.lastFullScreens.delete(windowId);
    this.pressOrders.get(windowId)?.clear();
    this.pressOrders.delete(windowId);
    this.windowCloses.set(windowId, this.closesOf(windowId) + 1);
  }

  public async commandAsync(command: WebViewCommand): Promise<WebViewAnswered> {
    if (command.action === WebViewAction.List)
      return this.list(command);
    if (command.action === WebViewAction.ClearProfile)
      return this.clears.clearAsync(() => this.clearProfileAsync(command));
    if (command.action === WebViewAction.RemoveKeptEntries)
      return this.clears.clearAsync(() => this.removeKeptAsync(command));
    if (command.action === WebViewAction.FindStoredSites)
      return this.findStoredSitesAsync(command);
    if (command.action === WebViewAction.SetPrivacy || command.action === WebViewAction.ClearSiteData)
      return this.changePrivacyAsync(command);
    const open = this.views.get(String(command.view));
    if (Object.isUndefined(open))
      return WebViewHost.fail(command.call, WebViewFailureKind.ViewClosed);
    if (open.info.module !== command.module)
      return WebViewHost.fail(command.call, WebViewFailureKind.NotOwned);
    if (!this.sites.isOpen && WebViewHost.SITE_ACTIONS.includes(command.action))
      return WebViewHost.fail(command.call, WebViewFailureKind.NotAllowed, Resources.sitesClosedReason);
    switch (command.action) {
      case WebViewAction.Navigate: {
        const navigation = await open.navigateAsync(String(command.value));
        return Object.isNull(navigation) ? WebViewHost.fail(command.call, WebViewFailureKind.ViewClosed) : new WebViewAnswered(command.call, navigation);
      }
      case WebViewAction.SetAllowedOrigins:
      case WebViewAction.SetPublicNavigation: {
        const policy = Array.isArray(command.value) ? null : JsonReader.fromValue(command.value);
        const origins = WebViewHost.readStrings(Object.isNull(policy) ? command.value : policy.readValue(Resources.originsField));
        const sites = Object.isNull(policy) ? [] : WebViewHost.readStrings(policy.readValue(Resources.networkSitesField));
        if (Object.isNull(origins) || !origins.every(t => WebViewOriginCheck.isEntry(t)) || Object.isNull(sites)
          || !sites.every(t => WebViewOriginCheck.isSiteOrigin(t) && !t.includes(Resources.webViewWildcard))) {
          await this.replaceOriginsAsync(open, [], false, []);
          return WebViewHost.fail(command.call, WebViewFailureKind.NotAllowed);
        }
        return await this.replaceOriginsAsync(open, origins, command.action === WebViewAction.SetPublicNavigation, sites)
          ? new WebViewAnswered(command.call) : WebViewHost.fail(command.call, WebViewFailureKind.Unavailable);
      }
      case WebViewAction.SetControlled: {
        if (await open.setControlledAsync(command.value === true))
          return new WebViewAnswered(command.call);
        if (command.value === true && open.needsNetworkReopen)
          return WebViewHost.fail(command.call, WebViewFailureKind.NetworkReopenRequired);
        if (!Object.isNull(open.unsavedPdfReason))
          return WebViewHost.fail(command.call, WebViewFailureKind.UnsavedPdf, open.unsavedPdfReason);
        return open.permissions.holdsDevices ? WebViewHost.fail(command.call, WebViewFailureKind.DevicesInUse, Resources.devicesInUse)
          : WebViewHost.fail(command.call, WebViewFailureKind.Unavailable);
      }
      case WebViewAction.LeaveFullScreen:
        open.leaveFullScreen();
        return new WebViewAnswered(command.call);
      case WebViewAction.SetDownloads:
        open.downloads.setPermit(JsonReader.fromValue(command.toJson()).readOneOf(Resources.valueField, WebViewHost.PERMITS));
        return new WebViewAnswered(command.call);
      case WebViewAction.SetFiltered:
        return open.setFiltered(command.value === true) ? new WebViewAnswered(command.call) : WebViewHost.fail(command.call, WebViewFailureKind.NotAllowed);
      case WebViewAction.Send: {
        const send = JsonReader.fromValue(command.value);
        return open.sendAsync(command.call, send.readString(Resources.methodField), send.readObject(Resources.paramsField).toJson(), send.readInteger(Resources.timeoutField));
      }
      default: {
        const answer = await open.actAsync(command.action);
        return Object.isNull(answer) ? WebViewHost.fail(command.call, WebViewFailureKind.Unavailable) : new WebViewAnswered(command.call, answer);
      }
    }
  }

  public flush(): void {
    if (!this.isConnected())
      return;
    const events = this.backlog.take();
    for (let start = 0; start < events.length; start += Resources.webViewBatchLimit)
      this.deliver(new WebViewEvents(events.slice(start, start + Resources.webViewBatchLimit)));
  }

  public tellRuntime(event: WebViewEvent): void {
    this.backlog.push(event);
    if (this.isFlushing)
      return;
    this.isFlushing = true;
    queueMicrotask(() => {
      this.isFlushing = false;
      this.flush();
    });
  }

  private async removeOffersAsync(module: string, profile: string, removal: WebViewSessionRemoval | null): Promise<void> {
    if (module !== this.localModule || this.offeredFiles.size === 0)
      return;
    const declaration = (await this.readDeclarationsAsync()).get(module);
    if (declaration?.savedPageProfile !== profile)
      return;
    for (const batch of this.offeredFiles)
      batch.remove(removal);
  }

  private async replaceOriginsAsync(open: OpenWebView, origins: readonly string[], isPublic: boolean, sites: readonly string[]): Promise<boolean> {
    const id = WebViewProfile.idOf(open.partition);
    const previous = this.networkRevocations.get(id);
    const removed = new Set(previous);
    for (const site of open.navigationPolicy.networkSites.keys())
      if (!sites.includes(site))
        removed.add(site);
    if (removed.size === 0) {
      open.setAllowedOrigins(origins, isPublic, sites);
      return true;
    }

    const pending = this.networkClosing.get(id);
    const kept = sites.filter(t => !removed.has(t));
    if (!Object.isUndefined(pending) && previous?.size === removed.size) {
      open.setAllowedOrigins(origins, isPublic, kept);
      return await pending && kept.length === sites.length;
    }

    this.networkRevocations.set(id, removed);
    const views = this.viewsOf(open.info.module, open.info.profileKey);
    const startsCleanup = Object.isUndefined(pending);
    const additional = startsCleanup ? removed : new Set([...removed].filter(t => !previous?.has(t)));
    const withdrawals = views.map(t => t.withdrawNetworkAsync(additional, startsCleanup));
    if (!Object.isUndefined(pending))
      withdrawals.push(pending);
    open.setAllowedOrigins(origins, isPublic, kept);
    const closing = this.closeNetworkAsync(id, removed, withdrawals);
    this.networkClosing.set(id, closing);
    try {
      return await closing && kept.length === sites.length;
    }
    finally {
      if (this.networkClosing.get(id) === closing)
        this.networkClosing.delete(id);
    }
  }

  private async closeNetworkAsync(id: string, removed: ReadonlySet<string>, withdrawals: readonly Promise<boolean>[]): Promise<boolean> {
    const sessions = [...this.caches].filter(([partition]) => WebViewProfile.idOf(partition) === id).map(([, cache]) => cache.session);
    const closes = sessions.map(t => {
      const close = t.closeConnectionsAsync?.bind(t);
      return Object.isUndefined(close) ? false : WebViewHost.clearsAsync(close);
    });
    const results = await Promise.all([...withdrawals, ...closes]);
    if (results.includes(false))
      return false;
    if (this.networkRevocations.get(id) === removed)
      this.networkRevocations.delete(id);
    return true;
  }

  private async clearProfileAsync(command: WebViewCommand): Promise<WebViewAnswered> {
    const reader = Object.isString(command.value) ? null : JsonReader.fromValue(command.value);
    const profileKey = reader?.readString(Resources.profileKeyField) ?? String(command.value);
    const named = reader?.readValue(Resources.kindsField);
    const kinds = Array.isArray(named) ? WebViewHost.DATA_KINDS.filter(t => named.includes(t)) : WebViewHost.DATA_KINDS;
    if (kinds.includes(WebViewDataKind.SiteData)) {
      for (const open of this.viewsOf(command.module, profileKey))
        open.signIns?.end();
      await this.removeOffersAsync(command.module, profileKey, null);
      this.noteClear(command.module, profileKey);
      this.closed.remove(command.module, profileKey, null);
    }
    const views = this.viewsOf(command.module, profileKey);
    for (const open of views)
      WebViewHost.clearView(open, kinds);
    const clears = await Promise.all(kinds.map(t => this.clearKindAsync(t, command.module, profileKey)));
    if (clears.includes(false))
      return WebViewHost.fail(command.call, WebViewFailureKind.Unavailable);
    if (kinds.includes(WebViewDataKind.SiteData))
      for (const open of views)
        this.report(open, WebViewHost.createEvent(open, WebViewEventKind.ProfileCleared, { [Resources.profileKeyField]: profileKey }));
    return new WebViewAnswered(command.call);
  }

  private async removeKeptAsync(command: WebViewCommand): Promise<WebViewAnswered> {
    const reader = Object.isString(command.value) ? null : JsonReader.fromValue(command.value);
    const profileKey = reader?.readString(Resources.profileKeyField) ?? String(command.value);
    const removal = Object.isNull(reader) ? null : WebViewSessionRemoval.fromJson(reader.readValue(Resources.entriesField));
    await this.removeOffersAsync(command.module, profileKey, removal);
    const { folder } = await this.profiles.readAsync(command.module, profileKey);
    const id = Resources.formatWebViewPartition(command.module, profileKey);
    for (const opening of [...this.openings].filter(t => t.profileId === id))
      opening.removals.push(removal);
    this.closed.remove(command.module, profileKey, removal);
    for (const open of this.viewsOf(command.module, profileKey))
      open.removeKept(removal);
    const isRemoved = await (Object.isNull(removal) ? this.store.dropProfileAsync(folder, command.module) : this.store.removeAsync(folder, command.module, removal));
    return isRemoved ? new WebViewAnswered(command.call) : WebViewHost.fail(command.call, WebViewFailureKind.Unavailable);
  }

  private viewsOf(module: string, profileKey: string): readonly OpenWebView[] {
    return [...this.views.values()].filter(t => t.info.module === module && t.info.profileKey === profileKey);
  }

  private noteClear(module: string, profileKey: string): void {
    const id = Resources.formatWebViewPartition(module, profileKey);
    this.profileClears.set(id, this.clearsOf(id) + 1);
  }

  private static clearView(open: OpenWebView, kinds: readonly WebViewDataKind[]): void {
    if (kinds.includes(WebViewDataKind.Permissions))
      open.forgetPermissions();
    if (kinds.includes(WebViewDataKind.SiteData))
      open.clearProfile();
  }

  private clearKindAsync(kind: WebViewDataKind, module: string, profileKey: string): Promise<boolean> {
    switch (kind) {
      case WebViewDataKind.SiteData:
        return this.clearSitesAsync(module, profileKey);
      case WebViewDataKind.Permissions:
        return this.forgetPermissionsAsync(module, profileKey);
      case WebViewDataKind.SavedFiles:
        return this.clearFilesAsync(module, profileKey);
    }
  }

  private async clearSitesAsync(module: string, profileKey: string): Promise<boolean> {
    const profile = await this.profiles.readAsync(module, profileKey);
    const caches = this.cachesOf(profile);
    const isDropped = await this.store.dropProfileAsync(profile.folder, module);
    const clears = await Promise.all([this.clearSoundsAsync(module, profileKey), ...caches.map(t => WebViewHost.clearsAsync(() => t.clearDataAsync()))]);
    return isDropped && !clears.includes(false);
  }

  private async clearFilesAsync(module: string, profileKey: string): Promise<boolean> {
    const caches = this.cachesOf(await this.profiles.readAsync(module, profileKey));
    const clears = await Promise.all(caches.map(t => WebViewHost.clearsAsync(() => t.clearFilesAsync())));
    return !clears.includes(false);
  }

  private cachesOf(profile: WebViewProfile): readonly WebViewCacheGuard[] {
    return [...new Set([profile.partition, profile.id])].map(t => this.readCache(t));
  }

  private async forgetPermissionsAsync(module: string, profileKey: string): Promise<boolean> {
    const book = this.bookOf(module, profileKey);
    const clears = await Promise.all([this.forgetCertificatesAsync(module, profileKey, null), book.loadAsync().then(() => this.clearChoicesAsync(module, profileKey, null))]);
    return !clears.includes(false);
  }

  private async forgetCertificatesAsync(module: string, profileKey: string, origin: string | null): Promise<boolean> {
    const id = Resources.formatWebViewPartition(module, profileKey);
    if (this.certificateBooks.get(id)?.clear(origin) !== true)
      return true;
    const sessions = [...this.caches].filter(([t]) => WebViewProfile.idOf(t) === id).map(([, t]) => t.session);
    const closes = await Promise.all(sessions.map(t => WebViewHost.clearsAsync(async () => t.closeConnectionsAsync?.())));
    return !closes.includes(false);
  }

  private async changePrivacyAsync(command: WebViewCommand): Promise<WebViewAnswered> {
    const declaration = (await this.readDeclarationsAsync()).get(command.module);
    if (declaration?.privacy?.settings !== true)
      return WebViewHost.fail(command.call, WebViewFailureKind.NotAllowed);
    const value = JsonReader.fromValue(command.value);
    const profileKey = value.readString(Resources.profileKeyField);
    if (command.action === WebViewAction.SetPrivacy) {
      const privacy = WebViewPrivacy.fromJson(value.readValue(Resources.privacyField));
      if (!Object.isNull(privacy.script) && !declaration.privacy.script)
        return WebViewHost.fail(command.call, WebViewFailureKind.NotAllowed);
      const id = Resources.formatWebViewPartition(command.module, profileKey);
      const before = this.privacies.get(id);
      this.privacies.set(id, privacy);
      if (!Object.isUndefined(before) && WebViewHost.formatRequestSettings(before) !== WebViewHost.formatRequestSettings(privacy))
        await Promise.all([...this.caches].filter(([t]) => WebViewProfile.idOf(t) === id).map(([, t]) => t.clearAsync(null)));
      return new WebViewAnswered(command.call);
    }
    const origin = value.readString(Resources.originField);
    if (!WebViewOriginCheck.isSiteOrigin(origin))
      return WebViewHost.fail(command.call, WebViewFailureKind.NotAllowed);
    const profile = await this.profiles.readAsync(command.module, profileKey);
    if (profile.isTemporary)
      return WebViewHost.fail(command.call, WebViewFailureKind.Unavailable);
    const areSoundsCleared = await this.clearSoundsAsync(command.module, profileKey, WebViewSite.hostOf(origin));
    return await WebViewHost.clearsAsync(() => this.readCache(profile.partition).clearSiteAsync(origin)) && areSoundsCleared
      ? new WebViewAnswered(command.call)
      : WebViewHost.fail(command.call, WebViewFailureKind.Unavailable);
  }

  private static formatRequestSettings(privacy: WebViewPrivacy): string {
    return JSON.stringify({ ...privacy.toJson(), [Resources.scriptField]: null });
  }

  private async findStoredSitesAsync(command: WebViewCommand): Promise<WebViewAnswered> {
    const declaration = (await this.readDeclarationsAsync()).get(command.module);
    const value = JsonReader.fromValue(command.value);
    const origins = WebViewHost.readStrings(value.readValue(Resources.originsField));
    if (declaration?.privacy?.siteUse !== true || Object.isNull(origins) || !origins.every(t => WebViewOriginCheck.isSiteOrigin(t)))
      return WebViewHost.fail(command.call, WebViewFailureKind.NotAllowed);
    const profile = await this.profiles.readAsync(command.module, value.readString(Resources.profileKeyField));
    const reader = profile.isTemporary ? undefined : this.readSession(profile.partition).openStorageReader?.();
    if (Object.isUndefined(reader))
      return WebViewHost.fail(command.call, WebViewFailureKind.Unavailable);
    this.storageReaders.add(reader);
    try {
      const stored = await new WebViewStoredSites(reader, (milliseconds, signal) => this.engine.waitAsync(milliseconds, signal)).findAsync(origins);
      return Object.isNull(stored) ? WebViewHost.fail(command.call, WebViewFailureKind.Unavailable) : new WebViewAnswered(command.call, [...stored]);
    }
    finally {
      this.storageReaders.delete(reader);
    }
  }

  private toolsOf(open: OpenWebView): WebViewDeveloperTools | null {
    const contents = open.contents;
    if (Object.isNull(contents))
      return null;
    const known = this.tools.get(open);
    if (!Object.isUndefined(known))
      return known;
    const tools = new WebViewDeveloperTools(contents, this.engine, this.toolsPlace, this.displays, this.platform,
      () => open.readTitle(contents), () => this.looks.get(open.windowId) ?? null, t => open.askNewWindow(t),
      (dock, share) => this.noteTools(open, dock, share), () => open.noteOutsidePress(), t => this.noteWindowKey(open.windowId, t), this.log);
    this.tools.set(open, tools);
    return tools;
  }

  private noteTools(open: OpenWebView, dock: WebViewToolsDock | null, share: number): void {
    const isOpen = !Object.isNull(dock);
    open.watchPause(isOpen);
    this.report(open, WebViewHost.createEvent(open, WebViewEventKind.DeveloperTools,
      { [Resources.isOpenField]: isOpen, ...isOpen ? { [Resources.dockField]: dock, [Resources.shareField]: share } : {} }));
  }

  private endToolsOfOther(open: OpenWebView, contents: IWebViewContents): void {
    const tools = this.tools.get(open);
    if (Object.isUndefined(tools) || tools.isFor(contents))
      return;
    tools.end();
    this.tools.delete(open);
  }

  private isStoragePage(request: IWebViewRequest): boolean {
    return request.url === Resources.emptyPage && request.resourceType === Resources.mainFrameResource
      && Object.isNumber(request.webContentsId) && [...this.storageReaders].some(t => t.contentsId === request.webContentsId);
  }

  private takeWindowLink(open: OpenWebView, id: string, url: string, origin: string | null): (() => boolean) | null {
    for (const view of this.views.values()) {
      const check = view.takeWindowLink(id, url, origin);
      if (!Object.isNull(check))
        return view !== open && view.windowId === open.windowId && view.info.module === open.info.module && view.partition === open.partition ? check : null;
    }
    return null;
  }

  private takeForm(open: OpenWebView, form: unknown, url: string): WebViewKeptForm | null {
    if (!Object.isString(form))
      return null;
    for (const view of [...this.views.values()].filter(t => t.info.module === open.info.module && t.partition === open.partition)) {
      const taken = view.takeForm(form, url);
      if (!Object.isNull(taken))
        return taken;
    }
    return null;
  }

  private async judgeHeadersAsync(partition: string, session: IWebViewSession, request: IWebViewRequest): Promise<IWebViewHeadersAnswer> {
    const answer = this.judgeHeaders(partition, session, request);
    const lead = this.findByContents(request.webContentsId)?.findLead(request) ?? null;
    if (answer.cancel || Object.isNull(lead))
      return answer;
    const cookies = await session.readCookiesAsync(request.url).catch(() => []);
    return { cancel: false, requestHeaders: lead.headersOf(request, answer.requestHeaders ?? request.requestHeaders ?? {}, cookies) };
  }

  private async handOverAsync<T extends { readonly cancel: boolean }>(partition: string, request: IWebViewRequest, answer: T,
    callback: (answer: T | { readonly cancel: true }) => void, refuse?: () => void, keepsAccess?: () => boolean): Promise<void> {
    if (!answer.cancel && this.check.isOwnEndpoint(request.url))
      await this.check.isPastEndpointsAsync(request.url);
    const isRefused = this.check.isOwnEndpoint(request.url);
    if (isRefused && !answer.cancel)
      refuse?.();
    callback(isRefused || keepsAccess?.() === false || this.refusesUntrusted(partition, request) ? { cancel: true } : answer);
  }

  private refusesUntrusted(partition: string, request: IWebViewRequest): boolean {
    return this.certificateBooks.get(WebViewProfile.idOf(partition))
      ?.refuses(request, !Object.isNull(this.findByContents(request.webContentsId)), !Object.isNull(this.findPopUp(request.webContentsId))) === true;
  }

  private judgeHeaders(partition: string, session: IWebViewSession, request: IWebViewRequest): IWebViewHeadersAnswer {
    if (this.serviceWorkerScripts.note(request))
      return { cancel: true };
    const privacy = this.privacies.get(WebViewProfile.idOf(partition));
    const own = this.findByContents(request.webContentsId) ?? this.findPopUp(request.webContentsId);
    const pages = Object.isNull(own) ? this.findWorkerPages(partition, session, request) : [own];
    if (pages.length === 0 && this.workerRequests.isJudged(request.id))
      return { cancel: true };
    return Object.isUndefined(privacy) ? { cancel: false } : WebViewPrivacyHeaders.judgeAll(privacy, request, WebViewHost.readAddresses(pages));
  }

  private async judgeWorkerResponseAsync(partition: string, session: IWebViewSession, request: IWebViewRequest): Promise<IWebViewResponseAnswer> {
    const pages = this.findWorkerPages(partition, session, request);
    const answer = await this.workerRequests.judgeResponseAsync(request, pages);
    const privacy = this.privacies.get(WebViewProfile.idOf(partition));
    const responseHeaders = answer.cancel || Object.isUndefined(privacy) ? null : WebViewPrivacyHeaders.withoutSetCookies(privacy, request, WebViewHost.readAddresses(pages));
    return Object.isNull(responseHeaders) ? answer : { ...answer, responseHeaders };
  }

  private findWorkerPages(partition: string, session: IWebViewSession, request: IWebViewRequest): readonly IWebViewRequestJudge[] {
    return WebViewWorkerRequests.findPages(request, [...[...this.views.values()].filter(t => t.partition === partition), ...[...this.popUps.values()].filter(t => t.isIn(session))]);
  }

  private static readAddresses(pages: readonly IWebViewRequestJudge[]): readonly string[] {
    return pages.map(({ contents }) => contents?.getURL()).filter(t => !Object.isUndefined(t));
  }

  private readSession(partition: string): IWebViewSession {
    return this.readCache(partition).session;
  }

  private readCache(partition: string): WebViewCacheGuard {
    const known = this.caches.get(partition);
    if (!Object.isUndefined(known))
      return known;
    const session = this.engine.readSession(partition);
    const folder = session.locateFolder();
    const cache = new WebViewCacheGuard(session, this.check, this.log, Object.isNull(folder) ? null : new WebViewCacheSign(folder));
    this.followSpelling(session);
    if (!Object.isNull(this.localModule))
      session.serveSavedPages?.(async request => {
        const host = new URL(request.url).host;
        for (const open of this.views.values()) {
          const page = open.savedPage;
          if (open.partition === partition && !Object.isNull(page) && new URL(page.access.address).host === host)
            return page.serveAsync(request, (milliseconds, signal) => this.engine.waitAsync(milliseconds, signal));
        }
        return new Response(null, { status: 404 });
      });
    session.prepareWorkers?.(t => WebViewPrivacyGuard.readWorkerScript(this.privacies.get(WebViewProfile.idOf(partition)) ?? null, t),
      () => this.log(Resources.formatWorkerScriptFailed(partition)));
    session.setPermissionRequestHandler((contents, permission, callback, request) => {
      const open = this.findByContents(contents?.id);
      if (open?.showsFile) {
        callback(false);
        return;
      }
      if (this.reachesNetwork(permission)) {
        callback(true);
        return;
      }
      if (permission === Resources.fullScreenPermission && !Object.isNull(open)) {
        open.askFullScreen(request);
        callback(true);
        return;
      }
      if (permission === Resources.copyPermission && !Object.isNull(open)) {
        void open.takesCopyAsync(request).then(callback);
        return;
      }
      if (permission === Resources.openExternalPermission && open?.followsExternalLink(request) === true) {
        callback(false);
        return;
      }
      const permissions = WebViewPermissionNames.read(permission, request.mediaTypes ?? []);
      if (permissions.length > 0 && !Object.isNull(open)) {
        void open.permissions.requestAsync(permissions, request).then(callback);
        return;
      }
      callback(false);
      void open?.refusePermissionAsync(permission, request);
    });
    session.setPermissionCheckHandler((contents, permission, request) => {
      const open = this.findByContents(contents?.id);
      if (this.reachesNetwork(permission))
        return open?.showsFile !== true;
      return !Object.isNull(open) && !open.showsFile && (permission === Resources.copyPermission || open.permissions.allows(WebViewPermissionNames.read(permission, request.mediaTypes ?? []), request));
    });
    session.setDevicePermissionHandler(() => false);
    session.setDisplayMediaRequestHandler((_contentsId, refuse) => refuse());
    const networkChecks = new Map<number, () => boolean>();
    session.onBeforeRequest((request, callback) => {
      networkChecks.delete(request.id);
      const owner = this.findByContents(request.webContentsId);
      const access = owner?.savedPage?.access;
      if (request.url.startsWith(`${Resources.savedPageScheme}:`)) {
        if (owner?.partition === partition && access?.redirects(request))
          callback({ cancel: false, redirectURL: access.redirectAddress });
        else
          callback({ cancel: owner?.partition !== partition || !access?.admit(request) });
        return;
      }
      if (request.resourceType === Resources.mainFrameResource)
        access?.end();
      if (this.isStoragePage(request)) {
        callback({ cancel: false });
        return;
      }
      if (this.refusesUntrusted(partition, request)) {
        callback({ cancel: true });
        return;
      }
      const popUp = this.findPopUp(request.webContentsId);
      if (!Object.isNull(popUp)) {
        void popUp.judgeRequestAsync(request).then(t => this.handOverAsync(partition, request, t, callback));
        return;
      }
      const open = this.findByContents(request.webContentsId);
      if (Object.isNull(open) && Object.isNumber(request.webContentsId) && !this.closedContents.has(request.webContentsId) && request.resourceType === Resources.mainFrameResource)
        this.log(Resources.formatWebViewPageWithoutView(request.webContentsId, URL.parse(request.url)?.origin ?? Resources.nullOrigin));
      if (Object.isNull(open) && this.allowsIconRequest(partition, request))
        callback({ cancel: false });
      else if (Object.isNull(open))
        void this.workerRequests.judgeRequestAsync(request, this.findWorkerPages(partition, session, request)).then(t => this.handOverAsync(partition, request, t, callback));
      else {
        const refuse = open.prepareRefusal(request);
        void open.judgeRequestAsync(request, check => networkChecks.set(request.id, check))
          .then(t => this.handOverAsync(partition, request, t, callback, refuse, networkChecks.get(request.id)));
      }
    });
    session.onBeforeSendHeaders((request, callback) => {
      const open = this.findByContents(request.webContentsId);
      if (request.url.startsWith(`${Resources.savedPageScheme}:`)) {
        const ticket = open?.savedPage?.access.issue(request);
        callback(Object.isNullOrUndefined(ticket) ? { cancel: true } : { cancel: false, requestHeaders: { [Resources.savedPageTicket]: ticket } });
        return;
      }
      open?.pictures.note(request);
      const refuse = open?.prepareRefusal(request);
      const keepsAccess = networkChecks.get(request.id);
      void this.judgeHeadersAsync(partition, session, request)
        .then(t => cache.sendAsync(request, t, this.findByContents(request.webContentsId)?.asksAnew === true))
        .then(t => this.handOverAsync(partition, request, t, callback, refuse, keepsAccess));
    });
    session.onHeadersReceived((request, answer) => {
      if (request.url.startsWith(`${Resources.savedPageScheme}:`)) {
        const page = this.findByContents(request.webContentsId)?.savedPage;
        answer({ cancel: !page?.access.active && !page?.isFailure(request.id, request.url) });
        return;
      }
      const popUp = this.findPopUp(request.webContentsId);
      const open = this.findByContents(request.webContentsId);
      const refuse = open?.prepareRefusal(request);
      const keepsAccess = networkChecks.get(request.id);
      const callback = (response: IWebViewResponseAnswer): void => void cache.judgeAsync(request, !response.cancel)
        .then(() => this.handOverAsync(partition, request, this.serviceWorkerScripts.guard(request, response), answer, refuse, keepsAccess));
      if (!Object.isNull(popUp))
        void popUp.judgeResponseAsync(request).then(callback);
      else if (Object.isNull(open) && (this.allowsIconRequest(partition, request) || this.isStoragePage(request)))
        callback({ cancel: false });
      else if (Object.isNull(open))
        void this.judgeWorkerResponseAsync(partition, session, request).then(callback);
      else
        void open.judgeResponseAsync(request).then(callback);
    });
    const stopStored = (response: IWebViewRequest | IWebViewRedirect): void => {
      if (cache.refusesStored(response))
        (this.findPopUp(response.webContentsId) ?? this.findByContents(response.webContentsId))?.contents?.stop();
    };
    session.onResponseStarted(response => {
      cache.noteStarted(response);
      stopStored(response);
    });
    session.onBeforeRedirect(redirect => {
      cache.noteRedirect(redirect);
      stopStored(redirect);
      (this.findPopUp(redirect.webContentsId) ?? this.findByContents(redirect.webContentsId) ?? this.workerRequests).noteRedirect(redirect);
    });
    session.onRequestEnded?.((contentsId, requestId, isAborted = false, isBlocked = false, error = null) => {
      networkChecks.delete(requestId);
      void cache.endAsync(requestId, error);
      this.workerRequests.endRequest(requestId);
      this.serviceWorkerScripts.endRequest(requestId);
      const views = [...this.views.values()];
      for (const open of views.filter(t => Object.isUndefined(contentsId) ? t.partition === partition : t.contents?.id === contentsId))
        open.noteRequestEnd(requestId, isAborted, isBlocked);
      for (const popUp of [...this.popUps.values()].filter(t => Object.isUndefined(contentsId) ? t.isIn(session) : t.contents.id === contentsId))
        popUp.noteRequestEnd(requestId);
    });
    session.onKeyAccounts?.((contentsId, accounts, choose, origin = Resources.nullOrigin) => {
      const view = this.findByContents(contentsId);
      const popUp = this.findPopUp(contentsId);
      if (!Object.isNull(contentsId) && !Object.isNull(view))
        view.securityKey.choose(contentsId, origin, accounts, choose);
      else if (Object.isNull(popUp))
        choose(null);
      else
        popUp.chooseKeyAccount(origin, accounts, choose);
    });
    session.on(Resources.willDownloadEvent, (event, item, contentsId) => {
      const open = this.findByContents(contentsId);
      (open ?? this.findPopUp(contentsId))?.noteDownload(item.getURL());
      const verdict = open?.downloads.take(item.getURL(), item.getURLChain()[0]) ?? WebViewDownloadVerdict.Refuse;
      if (!Object.isNull(open) && verdict !== WebViewDownloadVerdict.Refuse
        && this.downloads.start(open.windowId, open.info.module, open.info.id, item, open.downloads.choice, verdict))
        return;
      event.preventDefault();
      open?.refuse(Resources.downloadRequest);
      void this.downloads.clearRefusedAsync();
    });
    this.caches.set(partition, cache);
    return cache;
  }

  private certificateBookOf(module: string, profileKey: string, session: IWebViewSession): WebViewCertificateBook | null {
    if (!this.check.isUnlimited || Object.isUndefined(session.refusesUntrustedAsync))
      return null;
    const id = Resources.formatWebViewPartition(module, profileKey);
    const book = this.certificateBooks.get(id) ?? new WebViewCertificateBook();
    this.certificateBooks.set(id, book);
    return book;
  }

  private bookOf(module: string, profileKey: string): WebViewPermissionBook {
    const id = Resources.formatWebViewPartition(module, profileKey);
    const book = this.permissionBooks.get(id) ?? new WebViewPermissionBook(this.profiles.locate(module, profileKey), module, this.log,
      (origin, permissions) => this.endDevicesAsync(module, profileKey, origin, permissions));
    this.permissionBooks.set(id, book);
    return book;
  }

  private soundBookOf(module: string, profileKey: string): WebViewSoundBook {
    const id = Resources.formatWebViewPartition(module, profileKey);
    const book = this.soundBooks.get(id) ?? new WebViewSoundBook(this.profiles.locate(module, profileKey), module, this.log);
    this.soundBooks.set(id, book);
    return book;
  }

  private async clearSoundsAsync(module: string, profileKey: string, host: string | null = null): Promise<boolean> {
    const book = this.soundBookOf(module, profileKey);
    await book.loadAsync();
    const cleared = book.clearAsync(host);
    this.followSounds(module, profileKey, t => Object.isNull(host) || WebViewSite.isSameHost(WebViewSite.hostOf(t), host));
    return await cleared;
  }

  private clearChoicesAsync(module: string, profileKey: string, origin: string | null): Promise<boolean> {
    const cleared = this.bookOf(module, profileKey).clearAsync(origin);
    this.followSoundRule(module, profileKey, origin);
    return cleared;
  }

  private followSoundRule(module: string, profileKey: string, origin: string | null): void {
    this.followSounds(module, profileKey, t => Object.isNull(origin) || URL.parse(t)?.origin === origin);
  }

  private followSounds(module: string, profileKey: string, isAffected: (address: string) => boolean): void {
    for (const open of this.viewsOf(module, profileKey))
      open.followSoundRule(isAffected);
  }

  private startsSound(windowId: number, partition: string, view: string): boolean {
    const open = [this.attaching, this.claimed].find(t => t?.info.id === view && t.windowId === windowId && t.partition === partition);
    return open?.decideSound() === true;
  }

  private async endDevicesAsync(module: string, profileKey: string, origin: string | null, permissions: readonly WebViewPermission[]): Promise<void> {
    await Promise.all(this.viewsOf(module, profileKey).map(open => open.endDevicesAsync(origin, permissions,
      () => [...this.views.values()].filter(t => t !== open && t.contents?.isDestroyed() === false && open.contents?.sharesProcess(t.contents.id) === true))));
  }

  private async findBookAsync(module: unknown, profileKey: unknown): Promise<WebViewPermissionBook | null> {
    if (!Object.isString(module) || !Object.isString(profileKey) || !Resources.profileKeyPattern.test(profileKey))
      return null;
    const owner: string = module;
    const key: string = profileKey;
    const declaration = (await this.readDeclarationsAsync()).get(owner);
    if (Object.isUndefined(declaration) || declaration.permissions.length === 0)
      return null;
    const book = this.bookOf(owner, key);
    await book.loadAsync();
    return book;
  }

  private async askSystemAsync(permission: WebViewPermission): Promise<boolean> {
    try {
      return await this.engine.askSystemAsync?.(permission) ?? true;
    }
    catch (error) {
      this.log(Resources.formatWebViewSystemNotAsked(permission, String(error)));
      return false;
    }
  }

  private async keepOneAsync(open: OpenWebView): Promise<boolean> {
    try {
      await open.keepAsync();
      return true;
    }
    catch (error) {
      this.forget(open);
      this.log(Resources.formatWebViewNotKept(open.info.module, open.info.id, String(error)));
      return false;
    }
  }

  private findListed(windowId: number, listed: unknown): OpenWebView | null {
    const pair: readonly unknown[] = Array.isArray(listed) ? listed : [];
    return this.find(windowId, pair[0], pair[1]);
  }

  private find(windowId: number, module: unknown, view: unknown): OpenWebView | null {
    const open = Object.isString(view) ? this.views.get(view) : undefined;
    return !Object.isUndefined(open) && open.windowId === windowId && open.info.module === module ? open : null;
  }

  private allowsIconRequest(partition: string, request: IWebViewRequest): boolean {
    return Object.isUndefined(request.webContentsId) && [...this.views.values()].some(t => t.partition === partition && t.allowsIconRequest(request));
  }

  private reachesNetwork(permission: string): boolean {
    return this.check.isUnlimited && Resources.localNetworkPermissions.includes(permission);
  }

  private findPopUp(contentsId: number | null | undefined): WebViewPopUp | null {
    return Object.isNullOrUndefined(contentsId) ? null : this.popUps.get(contentsId) ?? null;
  }

  private startPopUp(open: OpenWebView, session: IWebViewSession, declaration: WebViewDeclaration, window: IPopUpWindow): void {
    const contents = window.contents;
    const name = Resources.formatPopUpName(open.info.id);
    const waitAsync = (milliseconds: number, signal: AbortSignal): Promise<void> => this.engine.waitAsync(milliseconds, signal);
    const filtering = new WebViewFiltering(open.info.id, declaration.filter, this.filterCaller, this.log, true);
    const guard = open.openPopUpGuard(randomUUID());
    this.remember(contents);
    const sound = new WebViewSound(open.usedHosts, open.mute);
    sound.noteOpened(contents);
    const popUp: WebViewPopUp = new WebViewPopUp(open.info.id, window, session, this.check, () => open.navigationPolicy, t => this.isShortcut(open.windowId, t),
      (t, answer) => this.pressInPopUp(popUp, open, t, answer), this.platform, new WebViewPrivacyGuard(name, () => this.privacies.get(WebViewProfile.idOf(open.partition)) ?? null, waitAsync, this.log),
      guard,
      new WebViewPopUpFilter(contents, filtering, () => open.isFiltered, waitAsync, !Object.isUndefined(session.onRequestEnded)),
      new WebViewSiteUse(declaration.privacy?.siteUse === true, t => open.notePopUpUse(t), sound), () => open.filterScript, t => open.notePopUpAddress(t), t => open.notePopUpRefusal(t), () => {
        this.popUps.delete(contents.id);
        sound.end();
        open.closePopUpGuard(guard);
      }, this.log,
      new WebViewSmallVideo(Resources.formatPopUpKey(contents.id), this.smallWindow, waitAsync, () => false, () => undefined, this.log), open.securityKey, open.offersLocal, () => this.cancelShortcut(open.windowId), t => this.forwardShortcut(open, t, true, () => undefined, true, () => popUp.closeAfterEvent()));
    window.on(Resources.focusEvent, () => this.noteFocus(open.windowId));
    this.popUps.set(contents.id, popUp);
    this.log(Resources.formatWebViewPopUpOpened(open.info.id));
  }

  private findByContents(contentsId: number | null | undefined): OpenWebView | null {
    if (Object.isNullOrUndefined(contentsId))
      return null;
    return [...this.views.values()].find(t => t.contents?.id === contentsId) ?? null;
  }

  private isBoundElsewhere(open: OpenWebView, contentsId: number): boolean {
    return [...this.views.values()].some(t => t !== open && t.contents?.id === contentsId);
  }

  private isAttachable(windowId: number, partition: string): boolean {
    return [...this.views.values()].some(t => t.windowId === windowId && t.partition === partition);
  }

  private claim(windowId: number, partition: string, view: string): boolean {
    const named = this.views.get(view) ?? null;
    this.attaching = !Object.isNull(named) && named.windowId === windowId && named.partition === partition ? named : null;
    const expected = this.expected.find(t => t.info.id === view && t.windowId === windowId && t.partition === partition && t.isRestorable) ?? null;
    const claimed = !Object.isNull(this.attaching) && this.attaching.isSessionPending ? this.attaching : expected;
    if (!Object.isNull(claimed))
      this.forget(claimed);
    this.claimed = claimed;
    return !Object.isNull(claimed);
  }

  private restore(windowId: number, contents: IWebViewContents): void {
    const open = this.claimed;
    const attaching = this.attaching;
    this.claimed = null;
    this.attaching = null;
    if (!Object.isNull(attaching) && attaching !== open && attaching.windowId === windowId)
      this.watchUnbound(attaching, contents);
    if (Object.isNull(open) || open.windowId !== windowId)
      return;
    const previous = open.contents;
    if (!Object.isNull(previous))
      this.remember(previous);
    this.endToolsOfOther(open, contents);
    void open.bindAsync(contents, true);
  }

  private bindAsync(open: OpenWebView, contents: IWebViewContents): Promise<boolean> {
    this.forget(open);
    this.unbound.delete(open);
    const previous = open.contents;
    if (!Object.isNull(previous) && previous.id !== contents.id)
      this.remember(previous);
    this.endToolsOfOther(open, contents);
    return open.bindAsync(contents);
  }

  private watchUnbound(open: OpenWebView, contents: IWebViewContents): void {
    this.unbound.set(open, new WebViewUnboundPage(contents));
    const lose = (): void => {
      if (this.unbound.get(open)?.contents !== contents || contents.isDestroyed())
        return;
      this.log(Resources.formatWebViewGuestLost(open.info.module, open.info.id));
      this.end(open);
    };
    contents.on(Resources.destroyedEvent, () => {
      if (this.unbound.get(open)?.contents === contents)
        this.unbound.delete(open);
    });
    contents.on(Resources.renderProcessGoneEvent, lose);
    contents.on(Resources.didFailLoadEvent, (_event, code, _description, _url, isMainFrame) => {
      if (isMainFrame && code !== Resources.webViewAbortedLoadCode)
        lose();
    });
  }

  private forget(open: OpenWebView): void {
    for (const list of [this.kept, this.expected]) {
      const index = list.indexOf(open);
      if (index >= 0)
        list.splice(index, 1);
    }
  }

  private inPane(windowId: number, info: WebViewInfo): readonly OpenWebView[] {
    return [...this.views.values()].filter(t => t.windowId === windowId && t.info.module === info.module && t.info.pane.equals(info.pane));
  }

  private hasRoom(windowId: number, info: WebViewInfo, closes: number, sessionKey: string | null): boolean {
    const others = this.inPane(windowId, info);
    return this.closesOf(windowId) === closes && others.length < Resources.webViewsPerPane && (Object.isNull(sessionKey) || !others.some(t => t.sessionKey === sessionKey));
  }

  private async prepareKeeperAsync(windowId: number, info: WebViewInfo, session: IWebViewSession, folder: string, rules: WebViewHistoryRules, allowsFiles: boolean,
    waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>): Promise<() => WebViewSessionKeeper> {
    const key = this.sessionKeyOf(windowId, info, rules.sessionKey);
    if (rules.startsFresh && !Object.isNull(key))
      this.store.drop(folder, key);
    const recordFolder = Object.isNull(key) ? null : session.locateFolder();
    const record = Object.isNull(key) || Object.isNull(recordFolder) ? null : new WebViewSessionRecord(this.store, recordFolder, key);
    const saved = Object.isNull(record) || rules.startsFresh ? null : await record.readAsync();
    const source = Object.isNull(rules.historyOf) ? null : this.find(windowId, info.module, rules.historyOf);
    const copy = source?.info.profileKey === info.profileKey ? await source.copySessionAsync() : null;
    const keepsFormText = rules.keepsFormText || !Object.isNull(record);
    const binding = allowsFiles && !Object.isNull(key) && !Object.isNull(record) && !Object.isNull(info.pane.instance)
      ? JSON.stringify([key.window, info.pane.name.text, info.pane.instance, key.name, info.profileKey, folder]) : null;
    return () => {
      const closed = Object.isNull(source) && !Object.isNull(rules.historyOf) ? this.closed.take(info.module, info.profileKey, rules.historyOf) : null;
      const history = Object.isNull(rules.historyOf) ? saved : (copy ?? closed ?? saved)?.withoutFiles() ?? null;
      return new WebViewSessionKeeper(record, history, waitAsync, keepsFormText, keepsFormText || rules.keepsClosedHistory, binding);
    };
  }

  private sessionKeyOf(windowId: number, info: WebViewInfo, sessionKey: string | null): WebViewSessionKey | null {
    const window = this.readWindowKey(windowId);
    return Object.isNull(sessionKey) || Object.isUndefined(window) ? null : new WebViewSessionKey(window, info.pane, sessionKey);
  }

  private forwardShortcut(open: OpenWebView, stroke: IKeyStroke, isInPopUp: boolean, answer: (hasRun: boolean, isWaiting?: boolean) => void, isSecond: boolean = false, closePopUp?: () => void): void {
    this.lastPress += 1;
    this.shortcutPresses.set(Resources.formatShortcutPress(open.windowId, this.lastPress), new ShortcutPress(open, answer, closePopUp));
    this.pressShortcut(open.windowId, stroke, this.lastPress, isInPopUp, isSecond || Object.isString(this.isShortcut(open.windowId, stroke)));
  }

  private pressInPopUp(popUp: WebViewPopUp, open: OpenWebView, stroke: IKeyStroke, answer: (hasRun: boolean, isWaiting?: boolean) => void): void {
    if (this.findCommand(open.windowId, stroke) === Resources.closeTabCommand)
      popUp.closeAfterEvent();
    else
      this.forwardShortcut(open, stroke, true, answer);
  }

  private isShortcut(windowId: number, stroke: IKeyStroke): boolean | string {
    const key = this.shortcuts.get(windowId)?.find(t => t.first.matches(stroke, this.platform));
    if (Object.isUndefined(key))
      return false;
    return Object.isNull(key.second) ? true : key.first.label(this.platform) + Resources.shortcutHintSuffix;
  }

  private closesOf(windowId: number): number {
    return this.windowCloses.get(windowId) ?? 0;
  }

  private clearsOf(id: string): number {
    return this.profileClears.get(id) ?? 0;
  }

  private report(open: OpenWebView, event: WebViewEvent): void {
    if (!WebViewHost.RUNTIME_EVENTS.includes(event.kind))
      this.sendToWindow(open.windowId, event);
    if (event.kind === WebViewEventKind.State)
      this.tools.get(open)?.setTitle(String(event.details[Resources.titleField]));
    if (event.kind === WebViewEventKind.FullScreen) {
      if (open.isFullScreen)
        this.lastFullScreens.set(open.windowId, open);
      this.fillScreen(open.windowId, [...this.views.values()].some(t => t.windowId === open.windowId && t.isFullScreen));
    }
    if (!WebViewHost.WINDOW_EVENTS.includes(event.kind))
      this.tellRuntime(event);
    if (event.kind === WebViewEventKind.State && Resources.webViewSchemes.includes(URL.parse(String(event.details[Resources.addressField]))?.protocol ?? String.empty))
      this.noteSite(WebViewProfile.idOf(open.partition) !== open.partition, t => this.tellKeyring(open, t));
  }

  private tellKeyring(open: OpenWebView, kind: KeyringNoticeKind): boolean {
    if (!this.views.has(open.info.id))
      return false;
    this.sendInput(open.windowId, {
      [Resources.moduleField]: open.info.module,
      [Resources.viewField]: open.info.id,
      [Resources.kindField]: kind
    });
    return true;
  }

  private list(command: WebViewCommand): WebViewAnswered {
    for (const event of this.downloads.listRunning(command.module))
      this.tellRuntime(event);
    return new WebViewAnswered(command.call, [...this.views.values()].filter(t => t.info.module === command.module).map(t => t.info.toJson()));
  }

  private remember(contents: IWebViewContents): void {
    if (contents.isDestroyed())
      return;
    const contentsId = contents.id;
    this.closedContents.add(contentsId);
    contents.on(Resources.destroyedEvent, () => this.closedContents.delete(contentsId));
  }

  private end(open: OpenWebView): void {
    this.views.delete(open.info.id);
    this.downloads.cancelWaiting(open.info.id);
    this.unbound.delete(open);
    if (this.lastFullScreens.get(open.windowId) === open)
      this.lastFullScreens.delete(open.windowId);
    for (const press of [...this.shortcutPresses.keys()])
      if (this.shortcutPresses.get(press)?.view === open)
        this.shortcutPresses.delete(press);
    this.forget(open);
    this.tools.get(open)?.end();
    this.tools.delete(open);
    const contents = open.contents;
    if (!Object.isNull(contents))
      this.remember(contents);
    open.saveSession();
    open.close();
    this.report(open, WebViewHost.createEvent(open, WebViewEventKind.Closed, {}));
  }

  private lose(open: OpenWebView): void {
    this.log(Resources.webViewLost);
    this.end(open);
  }

  private static async clearsAsync(clear: () => Promise<void>): Promise<boolean> {
    try {
      await clear();
      return true;
    }
    catch (error) {
      if (error instanceof ProfileNotClearedException)
        return false;
      throw error;
    }
  }

  private static read<T>(create: () => T): T | null {
    try {
      return create();
    }
    catch (error) {
      if (error instanceof JsonException || error instanceof ArgumentException)
        return null;
      throw error;
    }
  }

  private static readPress(press: unknown): IWebViewMouseEvent | null {
    const reader = JsonReader.fromValue(press);
    const kind = reader.readString(Resources.kindField);
    const type = Resources.heldMouseTypes.find(t => t === kind);
    const x = reader.readNumber(Resources.xField);
    const y = reader.readNumber(Resources.yField);
    const buttonIndex = reader.readInteger(Resources.buttonField);
    const button = Resources.mouseButtons.find((_, index) => index === buttonIndex);
    const clickCount = reader.readInteger(Resources.countField);
    const names = reader.readStringArray(Resources.modifiersField);
    const modifiers = Resources.mouseModifiers.filter(t => names.includes(t));
    if (Object.isUndefined(type) || Object.isUndefined(button) || (type === Resources.mouseDownType && (x < 0 || y < 0)) || clickCount < 1 || modifiers.length !== names.length)
      return null;
    const isMove = type === Resources.mouseMoveType;
    const event = { type, x, y, button, clickCount, modifiers: isMove ? [...modifiers, Resources.heldButtonModifiers[button]] : modifiers };
    return isMove || reader.hasField(Resources.globalXField) ? { ...event, globalX: reader.readNumber(Resources.globalXField), globalY: reader.readNumber(Resources.globalYField) } : event;
  }

  private pressOrderOf(windowId: number): WebViewPressOrder {
    const order = this.pressOrders.get(windowId) ?? new WebViewPressOrder((milliseconds, signal) => this.engine.waitAsync(milliseconds, signal));
    this.pressOrders.set(windowId, order);
    return order;
  }

  private static isSessionKey(value: unknown): value is string | null {
    return Object.isNull(value) || (Object.isString(value) && Resources.webViewSessionKeyPattern.test(value));
  }

  private static readZooms(value: unknown): WebViewZooms | null {
    try {
      return WebViewZooms.fromJson(value);
    }
    catch {
      return null;
    }
  }

  private static readStrings(value: unknown): readonly string[] | null {
    if (!Array.isArray(value))
      return null;
    const items: readonly unknown[] = value;
    const strings = items.filter((t): t is string => Object.isString(t));
    return strings.length === items.length ? strings : null;
  }

  private static createEvent(open: OpenWebView, kind: WebViewEventKind, details: JsonObject): WebViewEvent {
    return new WebViewEvent(open.info.module, open.info.id, kind, details);
  }

  private static fail(call: number, kind: WebViewFailureKind, message: string | null = null): WebViewAnswered {
    return new WebViewAnswered(call, null, new WebViewFailure(kind, null, message));
  }
}
