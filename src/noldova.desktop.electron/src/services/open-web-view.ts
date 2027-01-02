/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { randomUUID } from "node:crypto";
import { isIP } from "node:net";
import { JsonException, JsonReader, type JsonObject, type JsonValue } from "@noldova/context.json";
import {
  WebViewAction,
  WebViewAnswered,
  WebViewEvent,
  WebViewEventKind,
  WebViewFailure,
  WebViewFailureKind,
  WebViewHistoryKeys,
  WebViewNavigation,
  WebViewNavigationKind,
  WebViewSleepAnswer,
  WebViewZooms,
  type IKeyStroke,
  type WebViewDeclaration,
  type WebViewInfo,
  type WebViewPermission
} from "@noldova/desktop.protocol";
import { HeldInputKind } from "../enums/held-input-kind.js";
import type { ScrollPhase } from "../enums/scroll-phase.js";
import { WebAddressKind } from "../enums/web-address-kind.js";
import { WebViewAppLinkKind } from "../enums/web-view-app-link-kind.js";
import type { WebViewBoxOutcome } from "../enums/web-view-box-outcome.js";
import { WebViewReach } from "../enums/web-view-reach.js";
import type { IFrameNavigation } from "../interfaces/i-frame-navigation.js";
import type { IPopUpWindow } from "../interfaces/i-pop-up-window.js";
import type { IPreventableEvent } from "../interfaces/i-preventable-event.js";
import type { IWebViewAppLinkShell } from "../interfaces/i-web-view-app-link-shell.js";
import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { IWebViewFrame } from "../interfaces/i-web-view-frame.js";
import type { IWebViewInput } from "../interfaces/i-web-view-input.js";
import type { IWebViewInputEvent } from "../interfaces/i-web-view-input-event.js";
import type { IWebViewKeyEvent } from "../interfaces/i-web-view-key-event.js";
import type { IWebViewMenuParams } from "../interfaces/i-web-view-menu-params.js";
import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";
import type { IWebViewPermissionRequest } from "../interfaces/i-web-view-permission-request.js";
import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import type { IWebViewPressTarget } from "../interfaces/i-web-view-press-target.js";
import type { IWebViewRedirect } from "../interfaces/i-web-view-redirect.js";
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import type { IWebViewRequestAnswer } from "../interfaces/i-web-view-request-answer.js";
import type { IWebViewResponseAnswer } from "../interfaces/i-web-view-response-answer.js";
import type { IWebViewSentInput } from "../interfaces/i-web-view-sent-input.js";
import type { IWebViewSessionRead } from "../interfaces/i-web-view-session-read.js";
import type { IWebViewSession } from "../interfaces/i-web-view-session.js";
import type { IWebViewWheelTarget } from "../interfaces/i-web-view-wheel-target.js";
import type { IWebViewWheelTurn } from "../interfaces/i-web-view-wheel-turn.js";
import type { IWindowNavigation } from "../interfaces/i-window-navigation.js";
import type { IWindowOpenDetails } from "../interfaces/i-window-open-details.js";
import { CaughtFailure } from "../models/caught-failure.js";
import { EnabledDomain } from "../models/enabled-domain.js";
import { HeldWatchedKey } from "../models/held-watched-key.js";
import { ObservedPreventableEvent } from "../models/observed-preventable-event.js";
import { ScrollPosition } from "../models/scroll-position.js";
import { WebViewAgentTurn } from "../models/web-view-agent-turn.js";
import { WebViewAskedPage } from "../models/web-view-asked-page.js";
import type { WebViewFileRequest } from "../models/web-view-file-request.js";
import { WebViewHeldInput } from "../models/web-view-held-input.js";
import { WebViewHistory } from "../models/web-view-history.js";
import type { WebViewKeptForm } from "../models/web-view-kept-form.js";
import { WebViewLoadAgain } from "../models/web-view-load-again.js";
import { WebViewLocalGrant } from "../models/web-view-local-grant.js";
import { WebViewNetworkDependency } from "../models/web-view-network-dependency.js";
import { WebViewNavigationPolicy } from "../models/web-view-navigation-policy.js";
import { WebViewNavigationRequest } from "../models/web-view-navigation-request.js";
import { WebViewLinkPress } from "../models/web-view-link-press.js";
import { WebViewPageLead } from "../models/web-view-page-lead.js";
import { WebViewPendingLoad } from "../models/web-view-pending-load.js";
import { WebViewPermissionState } from "../models/web-view-permission-state.js";
import { WebViewPoint } from "../models/web-view-point.js";
import type { WebViewRefusedPage } from "../models/web-view-refused-page.js";
import { WebViewSavedSession } from "../models/web-view-saved-session.js";
import { WebViewScrollAnchor } from "../models/web-view-scroll-anchor.js";
import type { WebViewSentForm } from "../models/web-view-sent-form.js";
import { WebViewSessionRemoval } from "../models/web-view-session-removal.js";
import type { WebViewSignInRequest } from "../models/web-view-sign-in-request.js";
import { WindowOpenAnswer } from "../models/window-open-answer.js";
import { Resources } from "../resources.js";
import { WebViewShortcutWait } from "./web-view-shortcut-wait.js";
import { SavedPageLocation } from "../models/saved-page-location.js";
import { SavedPageFile } from "./saved-page-file.js";
import type { SiteGate } from "./site-gate.js";
import { WebViewAppLinkPolicy } from "./web-view-app-link-policy.js";
import { WebViewAppLinks } from "./web-view-app-links.js";
import { WebViewAskedAction } from "./web-view-asked-action.js";
import { WebViewAskedLoad } from "./web-view-asked-load.js";
import { WebViewBoxes } from "./web-view-boxes.js";
import { WebViewCommit } from "./web-view-commit.js";
import type { WebViewCertificateBook } from "./web-view-certificate-book.js";
import { WebViewCertificates } from "./web-view-certificates.js";
import { WebViewContentsRules } from "./web-view-contents-rules.js";
import { WebViewDismissal } from "./web-view-dismissal.js";
import { WebViewEventCut } from "./web-view-event-cut.js";
import { WebViewDownloadGate } from "./web-view-download-gate.js";
import { WebViewFavicon } from "./web-view-favicon.js";
import { WebViewFileChooser } from "./web-view-file-chooser.js";
import { WebViewFileRule } from "./web-view-file-rule.js";
import { WebViewFiltering } from "./web-view-filtering.js";
import { WebViewFocusHold } from "./web-view-focus-hold.js";
import { WebViewFormGuard } from "./web-view-form-guard.js";
import { WebViewFrameCommits } from "./web-view-frame-commits.js";
import { WebViewFrameLoads } from "./web-view-frame-loads.js";
import { WebViewFrameSessions } from "./web-view-frame-sessions.js";
import { WebViewFrameTyping } from "./web-view-frame-typing.js";
import { WebViewFrameValues } from "./web-view-frame-values.js";
import { WebViewGuestWait } from "./web-view-guest-wait.js";
import { WebViewHistoryPress } from "./web-view-history-press.js";
import { WebViewHistorySwipe } from "./web-view-history-swipe.js";
import { WebViewKeyInput } from "./web-view-key-input.js";
import { WebViewLedAddresses } from "./web-view-led-addresses.js";
import { WebViewLinkWatch } from "./web-view-link-watch.js";
import { WebViewMagnify } from "./web-view-magnify.js";
import { WebViewMenu } from "./web-view-menu.js";
import { WebViewMouseReports } from "./web-view-mouse-reports.js";
import { WebViewLoads } from "./web-view-loads.js";
import { WebViewLogins } from "./web-view-logins.js";
import { WebViewLocalAccess } from "./web-view-local-access.js";
import { WebViewLocalAddresses } from "./web-view-local-addresses.js";
import { WebViewLocalNames } from "./web-view-local-names.js";
import { WebViewOriginCheck } from "./web-view-origin-check.js";
import { WebViewPageReplacement } from "./web-view-page-replacement.js";
import { WebViewPause } from "./web-view-pause.js";
import type { WebViewPermissionBook } from "./web-view-permission-book.js";
import { WebViewPermissionGate } from "./web-view-permission-gate.js";
import { WebViewPictureSaver } from "./web-view-picture-saver.js";
import { WebViewPopUpAddresses } from "./web-view-pop-up-addresses.js";
import { WebViewPopUpBoxes } from "./web-view-pop-up-boxes.js";
import type { WebViewPressOrder } from "./web-view-press-order.js";
import { WebViewPressProof } from "./web-view-press-proof.js";
import { WebViewPdfViewer } from "./web-view-pdf-viewer.js";
import { WebViewPrintGuard } from "./web-view-print-guard.js";
import type { WebViewPrivacyGuard } from "./web-view-privacy-guard.js";
import { WebViewRefusals } from "./web-view-refusals.js";
import { WebViewSecurityKey } from "./web-view-security-key.js";
import { WebViewSentForms } from "./web-view-sent-forms.js";
import { WebViewSessionKeeper } from "./web-view-session-keeper.js";
import { WebViewSignIns } from "./web-view-sign-ins.js";
import { WebViewSiteUse } from "./web-view-site-use.js";
import { WebViewSmallVideo } from "./web-view-small-video.js";
import type { WebViewSmallWindow } from "./web-view-small-window.js";
import { WebViewSoundLearning } from "./web-view-sound-learning.js";
import type { WebViewSoundRule } from "./web-view-sound-rule.js";
import { WebViewMute } from "./web-view-mute.js";
import { WebViewSoundReport } from "./web-view-sound-report.js";
import { WebViewSound } from "./web-view-sound.js";
import { WebViewUsedHosts } from "./web-view-used-hosts.js";
import { WebViewStuckPage } from "./web-view-stuck-page.js";
import { WebViewWaitingMove } from "./web-view-waiting-move.js";
import { WebViewWheelSteps } from "./web-view-wheel-steps.js";
import { WebViewWheelZoom } from "./web-view-wheel-zoom.js";

export class OpenWebView implements IWebViewPressTarget, IWebViewWheelTarget {
  private readonly session: IWebViewSession;
  private readonly check: WebViewOriginCheck;
  private readonly local: WebViewLocalAccess;
  private readonly offersNetwork: boolean;
  private readonly localAddresses: WebViewLocalAddresses = new WebViewLocalAddresses(WebViewLocalAddresses.readOwn);
  private readonly declaration: WebViewDeclaration;
  private readonly siteUse: WebViewSiteUse;
  private readonly report: (event: WebViewEvent) => void;
  private readonly shortcutWait: WebViewShortcutWait;
  private readonly isShortcut: (stroke: IKeyStroke) => boolean | string;
  private readonly pressShortcut: (stroke: IKeyStroke, answer: (hasRun: boolean, isWaiting?: boolean) => void, isSecond?: boolean) => void;
  private readonly platform: string;
  private readonly waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>;
  private readonly now: () => number;
  private readonly lost: () => void;
  private readonly input: (kind: string, details?: JsonObject) => void;
  private readonly refusedPage: WebViewRefusedPage;
  private readonly log: (text: string) => void;
  private readonly readWindowPlace: () => WebViewPoint | undefined;
  private readonly filtering: WebViewFiltering;
  private readonly privacyGuard: WebViewPrivacyGuard;
  private readonly printGuard: WebViewPrintGuard;
  private readonly formGuard: WebViewFormGuard;
  private readonly openPopUp: (window: IPopUpWindow) => void;
  private readonly sites: SiteGate;
  private readonly certificates: WebViewCertificates | null;
  private readonly frameSessions: WebViewFrameSessions;
  private readonly frameTyping: WebViewFrameTyping;
  private readonly pause: WebViewPause;
  private readonly fileChooser: WebViewFileChooser;
  private readonly commit: WebViewCommit;
  private readonly loads: WebViewLoads = new WebViewLoads();
  private readonly focus: WebViewFocusHold;
  private readonly frameCommits: WebViewFrameCommits;
  private readonly frameLoads: WebViewFrameLoads = new WebViewFrameLoads();
  private readonly pdfViewer: WebViewPdfViewer = new WebViewPdfViewer();
  private isPdf: boolean = false;
  private isPdfHidden: boolean = false;
  private isInView: boolean = false;
  private pdfRefusal: string | null = null;
  private readonly keeper: WebViewSessionKeeper;
  private readonly endings: Set<(kind: WebViewFailureKind) => void> = new Set();
  private readonly inputEndings: Set<(kind: WebViewFailureKind) => void> = new Set();
  private readonly attachWaits: Map<(guest: IWebViewContents) => void, (kind: WebViewFailureKind) => void> = new Map();
  private readonly lookupsSettled: (() => void)[] = [];
  private readonly redirects: Set<number> = new Set();
  private readonly windowLinks: Map<string, (url: string, origin: string | null) => boolean> = new Map();
  private readonly sentForms: WebViewSentForms = new WebViewSentForms();
  private readonly led: WebViewLedAddresses;
  private readonly pagePolicies: Map<number, WebViewNavigationPolicy> = new Map();
  private noteRelayKeySent: (() => void) | null = null;
  private accessKeyPress: IKeyStroke | null = null;
  private readonly enabledDomains: Map<string, EnabledDomain> = new Map();
  private declinedCopy: IWebViewKeyEvent["modifiers"] = Resources.firstDeclinedCopy;
  private readonly untoldCopies: Map<IWebViewKeyEvent["modifiers"], number> = new Map();
  private isCopyDoubtful: boolean = false;
  private followsDeadKey: boolean = false;
  private readonly finds: Map<number, (found: JsonObject | null) => void> = new Map();
  private readonly waiting: WebViewNavigationRequest[] = [];
  private readonly loadStop: WebViewGuestWait = new WebViewGuestWait();
  private readonly sizeWait: WebViewGuestWait = new WebViewGuestWait();
  private readonly stuckPage: WebViewStuckPage;
  private readonly refusals: WebViewRefusals;
  private readonly quietRefusals: WebViewRefusals;
  private readonly favicon: WebViewFavicon;
  private readonly menu: WebViewMenu;
  private readonly dismissal: WebViewDismissal;
  private readonly link: WebViewLinkWatch;
  private readonly noteTarget: (event: unknown, url: string) => void;
  private readonly boxes: WebViewBoxes;
  private readonly pressOrder: WebViewPressOrder;
  private readonly mouseReports: WebViewMouseReports = new WebViewMouseReports();
  private windowRequests: readonly number[] = [];
  private lastInput: number | undefined;
  private lastPress: number | undefined;
  private lastNewPress: number | undefined;
  private lastPagePress: number | undefined;
  private pressRelays: number = 0;
  private readonly popUpAddresses: WebViewPopUpAddresses = new WebViewPopUpAddresses();
  private popUp: IPopUpWindow | null = null;
  private readonly sending: Set<number> = new Set();
  private settleClose: ((hasEnded: boolean) => void) | null = null;
  private popUpBoxes: WebViewPopUpBoxes | null = null;
  private lastLinkPress: number | undefined;
  private pressedLink: string | null = null;
  private networkLink: WebViewAskedPage | null = null;
  private relays: number = 0;
  private lastRelay: number | undefined;
  private linkAnswers: Promise<void> = Promise.resolve();
  private pendingAnswers: number = 0;
  private relayedInputs: number = 0;
  private relayedPresses: readonly symbol[] = [];
  private relayedReleases: readonly symbol[] = [];
  private heldInputs: readonly WebViewHeldInput[] = [];
  private undeliveredInputs: readonly WebViewHeldInput[] = [];
  private readonly keyDeliveries: Set<() => void> = new Set();
  private relayCopies: number = 0;
  private declinedKey: IKeyStroke | null = null;
  private isAnswerAwaited: boolean = false;
  private declinedWait: AbortController | null = null;
  private touchPoints: readonly unknown[] = [];
  private uncountedInputs: number = 0;
  private refusedPages: ReadonlyMap<number, string> = new Map();
  private pageLead: WebViewPageLead | null = null;
  private shownLead: WebViewPageLead | null = null;
  private askedPage: WebViewAskedPage | null = null;
  private admittedPages: ReadonlyMap<number, string> = new Map();
  private navigationWaits: Set<() => void> = new Set();
  private mainFrameId: string | null = null;
  private isNavigating: boolean = false;
  private isRequested: boolean = false;
  private releases: Set<() => void> = new Set();
  private policy: WebViewNavigationPolicy = new WebViewNavigationPolicy([]);
  private loadingPolicy: WebViewNavigationPolicy | null = null;
  private guest: IWebViewContents | null = null;
  private committedUrl: string | undefined;
  private committedLoad: number | null | undefined;
  private kept: WebViewHistory | null = null;
  private restored: readonly string[] = [];
  private restoring: IWebViewContents | null = null;
  private saved: WebViewSavedSession | null;
  private isSavedPending: boolean;
  private isSavedRefused: boolean = false;
  private passed: { readonly guest: IWebViewContents; readonly waiting: WebViewNavigationRequest[] } | null = null;
  private hasOpening: boolean = false;
  private loadOver: number | null = null;
  private asked: PromiseWithResolvers<WebViewNavigationPolicy> = Promise.withResolvers();
  private siteHold: PromiseWithResolvers<void> | null = null;
  private isStarted: boolean = false;
  private isEmpty: boolean;
  private keptScroll: ScrollPosition | null = null;
  private pendingScroll: { readonly guest: IWebViewContents; readonly scroll: ScrollPosition; readonly url: string | null; readonly count: number; readonly inputs: number } | null = null;
  private documentCount: number = 0;
  private isFormPage: boolean = false;
  private isFormSentAgain: boolean = false;
  private pageLoad: IWebViewRequest | null = null;
  private answeredPage: number | null = null;
  private readonly answering: Set<number> = new Set();
  private navigationCount: number = 0;
  private leaveCount: number = 0;
  private pressCount: number = 0;
  private linkPress: WebViewLinkPress | null = null;
  private askedCount: number = 0;
  private loadedAsk: number = 0;
  private askedLoad: WebViewAskedLoad | null = null;
  private inputCount: number = 0;
  private inPageCount: number = 0;
  private isSameAsSaved: () => boolean = () => false;
  private fileWithPageValue: string | null = null;
  private refocusGuest: IWebViewContents | null = null;
  private isCrashed: boolean = false;
  private readonly replacement: WebViewPageReplacement;
  private endingPage: PromiseWithResolvers<void> | null = null;
  private replacementNetwork: WebViewLocalGrant | null = null;
  private endingDevices: Promise<void> | null = null;
  private replacing: PromiseWithResolvers<void> | null = null;
  private pendingLoad: WebViewPendingLoad | null = null;
  private isAttached: boolean = false;
  private isReady: boolean = false;
  private lookupCount: number = 0;
  private pendingCount: number = 0;
  private actionCount: number = 0;
  private readonly waitingMoves: WeakMap<IWebViewContents, readonly WebViewWaitingMove[]> = new WeakMap();
  private followedLinks: number = 0;
  private pageReady: Promise<void> = Promise.resolve();
  private isPageReady: boolean = true;
  private documentReady: PromiseWithResolvers<void> | null = null;
  private historyRestored: Promise<void> = Promise.resolve();
  private watchedDown: Map<string, HeldWatchedKey> = new Map();
  private readonly historyPress: WebViewHistoryPress;
  private readonly smallVideo: WebViewSmallVideo;
  private readonly historySwipe: WebViewHistorySwipe;
  private readonly historyScript: string | null;
  private readonly swipesHistory: () => boolean;
  private readonly wheelZoom: WebViewWheelZoom;
  private readonly magnify: WebViewMagnify;
  private readonly wheelSteps: WebViewWheelSteps = new WebViewWheelSteps();
  private historyButton: string | null = null;
  private watching: Promise<void> = Promise.resolve();
  private isClosed: boolean = false;
  private isAsleepValue: boolean = false;
  private offeredFile: SavedPageLocation | null = null;
  private readonly fileAddresses = new Set<string>();
  private file: SavedPageFile | null = null;
  private unloadingNetwork: IWebViewContents | null = null;
  private pendingNetworkUnload: IWebViewContents | null = null;
  private pendingNetworkOrigin: string | null = null;
  private networkDocument: string | null = null;
  private networkBlank: (() => boolean) | null = null;
  private isControlled: boolean = false;
  private hasAskedForControl: boolean = false;
  private isControlAsked: boolean = false;
  private isControlPending: boolean = false;
  private waitingControls: number = 0;
  private typedAsk: number | null = null;
  private isStartHidden: boolean = false;
  private controlled: Promise<boolean> = Promise.resolve(true);
  private isFullScreenValue: boolean = false;
  private isFullScreenAllowed: boolean = false;
  private entering: symbol | null = null;
  private isLeaveDue: boolean = false;
  private readonly fullScreenAskers: Set<string | null> = new Set();
  private isAtTopEdge: boolean = false;
  private state: string = String.empty;
  private isLoadUntold: boolean = false;
  private zoomFactor: number = 1;
  private zooms: WebViewZooms = new WebViewZooms(1);
  private zoomedHost: string | null = null;
  private search: { readonly text: string; readonly matchCase: boolean } | undefined;
  private lastFind: number = 0;

  public readonly info: WebViewInfo;
  public readonly windowId: number;
  public readonly partition: string;
  public readonly downloads: WebViewDownloadGate;
  public readonly pictures: WebViewPictureSaver;
  public isSelected: boolean = false;
  public readonly permissions: WebViewPermissionGate;
  public readonly appLinks: WebViewAppLinks | null;
  public readonly signIns: WebViewSignIns | null;
  public readonly securityKey: WebViewSecurityKey;
  public readonly usedHosts: WebViewUsedHosts = new WebViewUsedHosts();
  private readonly sound: WebViewSound;
  public readonly mute: WebViewMute;
  private readonly learning: WebViewSoundLearning | null;
  private startAddress: string | null;

  public constructor(
    info: WebViewInfo,
    windowId: number,
    partition: string,
    session: IWebViewSession,
    check: WebViewOriginCheck,
    declaration: WebViewDeclaration,
    report: (event: WebViewEvent) => void,
    isShortcut: (stroke: IKeyStroke) => boolean | string,
    pressShortcut: (stroke: IKeyStroke, answer: (hasRun: boolean, isWaiting?: boolean) => void, isSecond?: boolean) => void,
    platform: string,
    waitAsync: (milliseconds: number, signal: AbortSignal) => Promise<void>,
    now: () => number,
    lost: () => void,
    input: (kind: string, details?: JsonObject) => void,
    refusedPage: WebViewRefusedPage,
    log: (text: string) => void,
    readWindowPlace: () => WebViewPoint | undefined,
    filtering: WebViewFiltering,
    inspectAsync: ((x: number, y: number) => Promise<boolean>) | null,
    keeper: WebViewSessionKeeper,
    privacyGuard: WebViewPrivacyGuard,
    printGuard: WebViewPrintGuard,
    openPopUp: (window: IPopUpWindow) => void,
    pressOrder: WebViewPressOrder,
    askForFilesAsync: (request: WebViewFileRequest) => Promise<readonly string[]>,
    sites: SiteGate,
    permissions: WebViewPermissionBook,
    askSystemAsync: (permission: WebViewPermission) => Promise<boolean>,
    offersLocal: boolean,
    swipesHistory: () => boolean,
    smallWindow: WebViewSmallWindow,
    appShell: IWebViewAppLinkShell | null,
    certificateBook: WebViewCertificateBook | null,
    cancelShortcut: () => void,
    soundRule: WebViewSoundRule | null = null,
    startAddress: string | null = null,
    startsMuted: boolean = false,
    offersNetwork: boolean = offersLocal) {
    this.offersNetwork = offersNetwork && !check.isUnlimited;
    this.shortcutWait = new WebViewShortcutWait(cancelShortcut);
    this.info = info;
    this.windowId = windowId;
    this.partition = partition;
    this.session = session;
    this.check = check;
    this.local = new WebViewLocalAccess(check, offersLocal, now);
    this.declaration = declaration;
    this.learning = Object.isNull(soundRule) ? null : new WebViewSoundLearning(t => void soundRule.learnAsync(t), waitAsync, now);
    this.mute = new WebViewMute(startsMuted);
    const soundReport = new WebViewSoundReport((isPlaying, isMuted) => this.emit(WebViewEventKind.SoundChanged, { [Resources.isPlayingField]: isPlaying, [Resources.isMutedField]: isMuted }), waitAsync, startsMuted);
    this.sound = new WebViewSound(this.usedHosts, this.mute, soundRule, this.learning, soundReport);
    this.startAddress = startAddress;
    this.siteUse = new WebViewSiteUse(declaration.privacy?.siteUse === true, t => this.emit(WebViewEventKind.PageUsed, { [Resources.originField]: t }), this.sound, this.learning);
    this.report = report;
    this.isShortcut = isShortcut;
    this.pressShortcut = pressShortcut;
    this.platform = platform;
    this.waitAsync = waitAsync;
    this.replacement = new WebViewPageReplacement(waitAsync);
    this.historyPress = new WebViewHistoryPress(waitAsync, now);
    this.smallVideo = new WebViewSmallVideo(info.id, smallWindow, waitAsync, () => this.followsAgentInput(), (isOpen, isAskedBack) =>
      this.emit(WebViewEventKind.PictureInPicture, { [Resources.isOpenField]: isOpen, [Resources.isAskedBackField]: isAskedBack }), log);
    this.securityKey = new WebViewSecurityKey(info.id, declaration.securityKeys, () => this.isControlAsked || this.followsAgentInput(), (kind, details) => this.emit(kind, details), waitAsync, now, log);
    this.historySwipe = new WebViewHistorySwipe(() => this.maySwipe(), t => this.canStep(t),
      t => this.input(Resources.inputSwipeKind, { [Resources.actionField]: t }), t => this.emit(WebViewEventKind.History, { [Resources.actionField]: t }), waitAsync, Date.now);
    this.historyScript = OpenWebView.historyScriptOf(declaration, platform === Resources.macPlatform);
    this.swipesHistory = swipesHistory;
    this.wheelZoom = new WebViewWheelZoom(info.id, t => this.zoomByWheel(t), log);
    this.magnify = new WebViewMagnify(info.id, declaration.magnify && platform === Resources.macPlatform, () => !this.hadRelay(), log);
    this.now = now;
    this.downloads = new WebViewDownloadGate(now);
    this.pictures = new WebViewPictureSaver(this.downloads);
    this.lost = lost;
    this.input = input;
    this.refusedPage = refusedPage;
    this.log = log;
    this.readWindowPlace = readWindowPlace;
    this.filtering = filtering;
    this.privacyGuard = privacyGuard;
    this.printGuard = printGuard;
    this.openPopUp = openPopUp;
    this.pressOrder = pressOrder;
    this.sites = sites;
    this.certificates = Object.isNull(certificateBook) ? null : new WebViewCertificates(certificateBook, session);
    this.frameSessions = new WebViewFrameSessions(info.id, privacyGuard, printGuard, log, this.historyScript, (declaration.history || declaration.magnify) && platform === Resources.macPlatform);
    this.frameSessions.takeFiles(null, declaration.fileUploads);
    this.frameTyping = new WebViewFrameTyping(this.frameSessions, () => this.isLeaving,
      (guest, method, params, noteSent) => this.typeAsync(guest, method, params, noteSent));
    this.pause = new WebViewPause(info.id, () => this.dropInput(), waitAsync, log);
    this.fileChooser = new WebViewFileChooser(info.id, askForFilesAsync, () => this.noteFilesGiven(), log);
    this.permissions = new WebViewPermissionGate(declaration.permissions, permissions,
      () => new WebViewPermissionState(this.readOrigin(), this.isControlAsked, !Object.isNull(this.popUp), this.isPagePressed(), this.pressCount, this.relays),
      t => this.wasFramePressedAsync(t), askSystemAsync, (reason, asked, request) => this.refuseAsked(reason, asked, request), (kind, details) => this.emit(kind, details), () => this.focusPageAsync());
    this.signIns = declaration.signIns && check.isUnlimited ? new WebViewSignIns((kind, details) => this.emit(kind, details)) : null;
    this.appLinks = !declaration.appLinks || Object.isNull(appShell) ? null : new WebViewAppLinks(appShell, (reason, origin) => this.refuse(reason, origin),
      (kind, details) => this.emit(kind, details));
    const hasRequestEnds = !Object.isUndefined(session.onRequestEnded);
    this.commit = new WebViewCommit(waitAsync, hasRequestEnds);
    this.focus = new WebViewFocusHold(waitAsync);
    this.stuckPage = new WebViewStuckPage(waitAsync);
    this.frameCommits = new WebViewFrameCommits(waitAsync, hasRequestEnds);
    this.keeper = keeper;
    this.offeredFile = keeper.saved?.locationFor(keeper.fileBinding) ?? null;
    this.saved = keeper.saved?.withoutFiles() ?? null;
    this.formGuard = new WebViewFormGuard(info.id, keeper.keepsFormText, this.saved, waitAsync, log, () => this.noteSessionChange());
    this.led = new WebViewLedAddresses(this.saved?.history ?? null);
    this.isSavedPending = !Object.isNull(keeper.saved);
    this.isEmpty = !this.isSavedPending;
    this.lastInput = undefined;
    this.lastPress = undefined;
    this.lastNewPress = undefined;
    this.lastPagePress = undefined;
    this.lastLinkPress = undefined;
    this.committedUrl = undefined;
    this.committedLoad = undefined;
    this.search = undefined;
    this.dismissal = new WebViewDismissal((watch, reason) =>
      this.input(Resources.inputDismissedKind, { [Resources.dismissalField]: { [Resources.dismissalWatchField]: watch, [Resources.dismissalReasonField]: reason } }));
    this.link = new WebViewLinkWatch(t => this.input(Resources.inputLinkKind, { [Resources.linkField]: t?.toJson(this.readWindowPlace() ?? null) ?? null }),
      (t, isFocusCounted) => this.hasLinkAsync(t, isFocusCounted), t => this.hasLinkAsync(t, true), waitAsync, now);
    this.noteTarget = (_event, url) => this.link.note(url);
    this.boxes = new WebViewBoxes(t => {
      this.leaveFullScreen();
      this.input(Resources.boxKind, { [Resources.boxField]: t.toJson() });
    }, t => this.input(Resources.boxEndedKind, { [Resources.idField]: t }), t => this.refuse(Resources.boxRequest, t), waitAsync, now);
    this.menu = new WebViewMenu(session, inspectAsync, waitAsync, Date.now, () => this.input(Resources.inputMenuEndedKind), this.pictures);
    this.refusals = new WebViewRefusals(waitAsync, (request, origin) => this.reportRefusal(request, origin));
    this.quietRefusals = new WebViewRefusals(waitAsync, name => this.tellConsole(Resources.formatPermissionRefusedScript(name)));
    this.favicon = new WebViewFavicon(session, check, () => [...this.policy.origins, ...this.local.pageOrigins], waitAsync, t => this.emit(WebViewEventKind.Favicon, { [Resources.imageField]: t }));
  }

  public get contents(): IWebViewContents | null {
    return this.guest;
  }

  public get contentsId(): number | null {
    return this.guest?.id ?? null;
  }

  public get isAsleep(): boolean {
    return this.isAsleepValue;
  }

  public get isRestorable(): boolean {
    return !Object.isNull(this.kept) && !this.isClosed;
  }

  public get isSessionPending(): boolean {
    return this.isSavedPending && !this.isClosed;
  }

  public get sessionKey(): string | null {
    return this.keeper.name;
  }

  public get asksAnew(): boolean {
    return this.loadOver === this.navigationCount;
  }

  public get isFullScreen(): boolean {
    return this.isFullScreenValue;
  }

  public get navigationPolicy(): WebViewNavigationPolicy {
    return this.policy;
  }

  public get offersLocal(): boolean {
    return this.local.isOffered;
  }

  public get personPolicy(): WebViewNavigationPolicy {
    return this.policy.openingLocal(this.local.isOffered, this.local.isOffered || this.offersNetwork);
  }

  public get zoom(): number {
    return this.zoomFactor;
  }

  public async keepAsync(): Promise<void> {
    const guest = this.guest;
    this.leaveBoxes(false, null);
    const kept = this.readCommittedHistory(false);
    if (Object.isNull(guest) || Object.isNull(kept))
      return;
    this.kept = kept;
    this.keptScroll = null;
    const pending = this.findPendingScroll(guest);
    if (!Object.isNull(pending)) {
      this.log(Resources.formatWebViewScrollKeptPending(this.info.module, this.info.id, pending.x, pending.y));
      this.keptScroll = pending;
      return;
    }
    const scroll = await this.readScrollAsync(guest);
    if (this.kept !== kept)
      return;
    if (Object.isNull(scroll))
      this.log(Resources.formatWebViewScrollNotKept(this.info.module, this.info.id));
    this.keptScroll = scroll;
  }

  public saveSession(): void {
    const history = this.readCommittedHistory();
    this.keeper.saveLast(Object.isNull(history) ? null : this.formGuard.keepJudged(history));
  }

  public async copySessionAsync(): Promise<WebViewSavedSession | null> {
    if (this.isSavedPending)
      return this.saved;
    const read = await this.readSessionAsync();
    return Object.isNull(read) ? this.copyLastSession() : this.keeper.copy(read);
  }

  public copyLastSession(): WebViewSavedSession | null {
    return this.isSavedPending ? this.saved : this.keeper.copyLast(this.readLastHistory());
  }

  public dropSession(): void {
    this.keeper.drop();
  }

  public async sleepAsync(asks: () => boolean = () => false): Promise<WebViewSleepAnswer> {
    const guest = this.guest;
    const uses = this.countUses();
    const reason = await this.findAwakeReasonAsync(asks);
    if (!Object.isNull(reason))
      return reason;
    const session = await this.readSessionAsync();
    const late = this.findAwakeReason(asks);
    if (!Object.isNull(late))
      return late;
    if (Object.isNull(guest) || Object.isNull(session) || this.countUses() !== uses || !this.isBound(guest))
      return WebViewSleepAnswer.Unclear;
    if (!await this.endPageAsync(guest))
      return WebViewSleepAnswer.RefusesToClose;
    this.isAsleepValue = true;
    await this.keeper.sleepAsync(session);
    return WebViewSleepAnswer.Asleep;
  }

  public async findAwakeReasonAsync(asks: () => boolean = () => false): Promise<WebViewSleepAnswer | null> {
    const guest = this.guest;
    const reason = this.findAwakeReason(asks);
    if (!Object.isNull(reason) || Object.isNull(guest))
      return reason;
    return await this.findUnsentAsync(guest) ?? this.findAwakeReason(asks);
  }

  public async findMoveLossesAsync(): Promise<readonly WebViewSleepAnswer[]> {
    const guest = this.guest;
    if (Object.isNull(guest) || guest.isDestroyed())
      return [];
    return this.findLossesAsync(guest, await this.readForMoveAsync(guest));
  }

  public get isAsSavedForMove(): boolean {
    return this.isSameAsSaved();
  }

  public get fileWithPage(): string | null {
    return this.fileWithPageValue;
  }

  public async saveForMoveAsync(accepted: ReadonlySet<string>): Promise<boolean> {
    const guest = this.guest;
    this.fileWithPageValue = null;
    this.holdForMove(guest, null);
    if (Object.isNull(guest) || guest.isDestroyed())
      return true;
    const read = await this.readForMoveAsync(guest);
    this.holdForMove(guest, read);
    const isAccepted = (!Object.isNull(read) || !this.hasHistoryToKeep(guest)) && (await this.findLossesAsync(guest, read)).every(t => accepted.has(t));
    if (!isAccepted)
      this.log(Resources.formatWebViewNotMoved(this.info.module, this.info.id));
    const isSaved = isAccepted && (Object.isNull(read) || await this.keeper.saveNowAsync(read.session, read.holdsPage));
    this.noteSessionChange();
    this.fileWithPageValue = isSaved && read?.holdsPage === true ? this.keeper.file : null;
    return isSaved;
  }

  private holdForMove(guest: IWebViewContents | null, read: IWebViewSessionRead | null): void {
    const mark = read?.mark ?? this.markHistory(null);
    this.isSameAsSaved = () => this.guest === guest && this.readMark(Object.isNull(read) ? null : guest) === mark;
  }

  private readMark(guest: IWebViewContents | null): string | null {
    try {
      return this.markHistory(Object.isNull(guest) || guest.isDestroyed() ? null : guest.readHistory());
    }
    catch (error) {
      this.log(Resources.formatWebViewSessionNotRead(this.info.module, this.info.id, String(error)));
      return null;
    }
  }

  private markHistory(history: WebViewHistory | null): string {
    return [this.countUses(), this.inPageCount, history?.index, history?.entries.length].join();
  }

  private async findLossesAsync(guest: IWebViewContents, read: IWebViewSessionRead | null): Promise<readonly WebViewSleepAnswer[]> {
    const { holdsPdf } = this.frameSessions;
    const [refusal, text] = await Promise.all([holdsPdf ? this.readPdfRefusalAsync(guest) : null, this.isPdf && holdsPdf ? null : this.findLostTextAsync(guest, read)]);
    return [
      ...this.permissions.holdsDevices ? [WebViewSleepAnswer.DevicesInUse] : [],
      ...this.sending.size > 0 ? [WebViewSleepAnswer.Sending] : [],
      ...Object.isNull(refusal) ? [] : [WebViewSleepAnswer.UnsavedPdf],
      ...Object.isNull(text) ? [] : [text],
      ...this.showsFile ? [WebViewSleepAnswer.SavedPage] : []
    ];
  }

  private async findLostTextAsync(guest: IWebViewContents, read: IWebViewSessionRead | null): Promise<WebViewSleepAnswer | null> {
    const lost = Object.isNull(this.keeper.name) ? null : await this.formGuard.findLostAsync(guest);
    return lost ?? (read?.holdsPage === true ? null : await this.formGuard.findUnsentAsync(guest));
  }

  private async readForMoveAsync(guest: IWebViewContents): Promise<IWebViewSessionRead | null> {
    if (Object.isNull(this.keeper.name))
      return null;
    const isSettled = await this.formGuard.settleAsync(guest);
    for (let reads = 0; reads < Resources.webViewMoveReadLimit; reads++) {
      const read = await this.readPageStateAsync();
      if (!Object.isNull(read))
        return { ...read, holdsPage: isSettled && read.holdsPage && this.keeper.keepsPage(read.session) };
    }
    return null;
  }

  private hasHistoryToKeep(guest: IWebViewContents): boolean {
    return !Object.isNull(this.keeper.name) && !Object.isUndefined(this.committedUrl) && !guest.isDestroyed() && ![String.empty, Resources.blankPage].includes(guest.getURL());
  }

  private findAwakeReason(asks: () => boolean): WebViewSleepAnswer | null {
    const guest = this.guest;
    if (this.isShown)
      return WebViewSleepAnswer.Shown;
    if (Object.isNull(this.keeper.name))
      return WebViewSleepAnswer.NoSession;
    if (Object.isNull(guest) || guest.isDestroyed() || !this.takesCalls(guest) || Object.isUndefined(this.committedUrl) || this.isNavigating || this.isLoading(guest) || !Object.isNull(this.settleClose))
      return WebViewSleepAnswer.NoPage;
    if (guest.isCurrentlyAudible())
      return WebViewSleepAnswer.Sound;
    if (this.smallVideo.isOut)
      return WebViewSleepAnswer.PictureInPicture;
    if (this.permissions.holdsDevices)
      return WebViewSleepAnswer.DevicesInUse;
    if (this.sending.size > 0)
      return WebViewSleepAnswer.Sending;
    if (!Object.isNull(this.popUp))
      return WebViewSleepAnswer.PopUp;
    if (this.boxes.isOpen || this.permissions.isAsking || asks())
      return WebViewSleepAnswer.Question;
    return guest.isDevToolsOpened() ? WebViewSleepAnswer.DeveloperTools : null;
  }

  private async findUnsentAsync(guest: IWebViewContents): Promise<WebViewSleepAnswer | null> {
    if (this.frameSessions.holdsPdf && !Object.isNull(await this.readPdfRefusalAsync(guest)))
      return WebViewSleepAnswer.UnsavedPdf;
    return this.isPdf && this.frameSessions.holdsPdf ? null : await this.formGuard.findUnsentAsync(guest);
  }

  private countUses(): string {
    return [this.navigationCount, this.documentCount, this.inputCount].join();
  }

  private endPageAsync(guest: IWebViewContents): Promise<boolean> {
    return new Promise(resolve => {
      this.settleClose = resolve;
      void guest.closeUnlessRefusedAsync().catch(() => false).then(hasLeft => {
        if (!hasLeft && this.settleClose === resolve)
          this.endClose(false);
      });
    });
  }

  private endClose(hasEnded: boolean): boolean {
    const settle = this.settleClose;
    this.settleClose = null;
    settle?.(hasEnded);
    return !Object.isNull(settle);
  }

  public async bindAsync(guest: IWebViewContents, isPristine: boolean = false): Promise<boolean> {
    const previous = this.guest;
    if (this.isClosed)
      return false;
    if (!Object.isNull(previous) && previous.id === guest.id)
      return true;
    this.boxes.end();
    this.boxes.stay();
    if (!Object.isNull(previous)) {
      this.endClose(false);
      this.sending.clear();
      this.leaveQuestions();
      this.securityKey.end();
      this.setFullScreen(false);
      this.favicon.close();
      this.filtering.endRequests();
      this.endCommits();
      this.pdfViewer.endWaits(false);
      this.frameLoads.clear();
      this.loadStop.end(previous);
      this.sizeWait.end(previous);
      this.endFind();
      this.end(WebViewFailureKind.Unavailable);
      this.releaseCalls();
      this.link.leave();
    }
    this.guest?.removeListener(Resources.updateTargetUrlEvent, this.noteTarget);
    this.pendingNetworkUnload = null;
    this.guest = guest;
    this.leaveHistoryPresses();
    this.historySwipe.stop();
    this.hearTargets(guest);
    this.pressOrder.forget(this);
    this.mouseReports.clear();
    this.siteUse.noteDocument(guest, guest.getURL());
    const ready = Promise.withResolvers<void>();
    this.pageReady = ready.promise;
    this.isPageReady = false;
    this.forgetDeclined();
    this.documentReady = null;
    this.historyRestored = Promise.resolve();
    try {
      return await this.startGuestAsync(guest, previous, isPristine);
    }
    finally {
      this.documentReady = ready;
      void this.historyRestored.then(() => this.markPageReady(ready));
    }
  }

  private markDocumentReady(guest: IWebViewContents): void {
    if (this.isBound(guest) && !Object.isNull(this.documentReady))
      this.markPageReady(this.documentReady);
  }

  private markPageReady(ready: PromiseWithResolvers<void>): void {
    ready.resolve();
    if (this.pageReady !== ready.promise || this.isPageReady)
      return;
    this.isPageReady = true;
    this.deliverHeld();
  }

  private async startGuestAsync(guest: IWebViewContents, previous: IWebViewContents | null, isPristine: boolean): Promise<boolean> {
    this.isAttached = false;
    this.isReady = false;
    this.focus.reset();
    this.loads.leave();
    this.isCrashed = false;
    this.menu.clear();
    this.refusedPages = new Map();
    this.admittedPages = new Map();
    this.navigationWaits = new Set();
    this.resetPause();
    this.frameTyping.reset();
    this.mainFrameId = null;
    this.pressedLink = null;
    this.networkLink = null;
    this.pagePolicies.clear();
    this.redirects.clear();
    this.loadingPolicy = null;
    this.isNavigating = false;
    this.isRequested = false;
    this.pendingLoad = null;
    const policy = this.policy.openingLocal(this.local.shows(this.committedUrl));
    this.local.clear();
    if (!Object.isNull(previous) && !previous.isDestroyed() && previous.debugger.isAttached())
      previous.debugger.detach();
    if (isPristine)
      guest.startProcess();
    this.listen(guest);
    OpenWebView.forgetStart(guest);
    const details = this.readState(guest);
    this.state = JSON.stringify(details);
    this.isLoadUntold = guest.isLoading();
    if (![String.empty, Resources.blankPage].includes(guest.getURL())) {
      this.isLoadUntold = false;
      this.takeSiteZoom(guest.getURL());
      this.emit(WebViewEventKind.State, details);
    }
    this.restoreZoom();
    const count = this.navigationCount;
    const [failure] = await Promise.all([this.attachAsync(guest), isPristine ? this.startPristineAsync(guest, count, policy) : null]);
    if (!Object.isNull(failure)) {
      if (this.guest === guest)
        this.loseUnlessEnding(guest, failure);
      return false;
    }
    if (this.guest !== guest)
      return false;
    if (!isPristine)
      await this.startAsync(guest, false, count, policy);
    return true;
  }

  public noteWindowScroll(type: string): void {
    if (type === Resources.gestureScrollBeginType)
      this.historySwipe.beginInWindow();
    if (type === Resources.gestureScrollEndType)
      this.historySwipe.settleInWindow();
  }

  public noteScrollPhase(phase: ScrollPhase): void {
    this.historySwipe.notePhase(phase);
  }

  public setAllowedOrigins(origins: readonly string[], allowPublicNavigation: boolean = false, networkSites: readonly string[] = []): void {
    const previous = this.policy;
    const approvals = new Map<string, symbol>();
    for (const site of networkSites)
      approvals.set(site, previous.networkSites.get(site) ?? Symbol());
    this.policy = new WebViewNavigationPolicy(origins, allowPublicNavigation ? previous.permission ?? Symbol() : null, false, false, null, null, approvals);
    const guest = this.guest;
    if (allowPublicNavigation === Object.isNull(previous.permission))
      this.pressedLink = null;
    if (!allowPublicNavigation && !Object.isNull(previous.permission)) {
      this.pagePolicies.clear();
      this.loadingPolicy = null;
      this.askedLoad = null;
      this.replacementNetwork = null;
      this.local.endPublicNavigation(this.policy);
      if (!Object.isNull(guest) && !guest.isDestroyed() && (guest.isLoading() || this.isNavigating)) {
        this.leaveLink();
        guest.stop();
      }
    }
    else if (allowPublicNavigation && Object.isNull(previous.permission) && (guest?.isLoading() || this.isNavigating))
      this.loadingPolicy ??= previous;
  }

  public async withdrawNetworkAsync(sites: ReadonlySet<string>, startsCleanup: boolean): Promise<boolean> {
    const policy = this.policy;
    const kept = [...policy.networkSites.keys()].filter(t => !sites.has(t));
    if (kept.length !== policy.networkSites.size)
      this.setAllowedOrigins(policy.origins, !Object.isNull(policy.permission), kept);
    const guest = this.guest;
    if (Object.isNull(guest) || guest.isDestroyed())
      return true;
    if (guest === this.pendingNetworkUnload ? !startsCleanup : !this.local.reliesOn(sites))
      return true;
    this.pendingNetworkUnload = guest;
    this.end(WebViewFailureKind.NotAllowed);
    this.endAttachWaits(WebViewFailureKind.NotAllowed);
    this.closePopUp();
    this.leaveLink();
    this.filtering.endRequests();
    guest.stop();
    this.unloadingNetwork = guest;
    try {
      await guest.loadURL(Resources.blankPage);
    }
    catch {
      return guest.isDestroyed();
    }
    finally {
      this.unloadingNetwork = null;
    }
    if (this.pendingNetworkUnload === guest)
      this.pendingNetworkUnload = null;
    if (this.guest === guest && this.local.reliesOn(sites))
      this.local.clear();
    return true;
  }

  public revokePublicNavigation(): void {
    if (!Object.isNull(this.policy.permission))
      this.setAllowedOrigins(this.policy.origins);
  }

  public get isFiltered(): boolean {
    return this.filtering.isFiltered;
  }

  public get filterScript(): string | null {
    return this.filtering.pageScript;
  }

  public notePopUpAddress(url: string): void {
    this.popUpAddresses.note(url);
  }

  public notePopUpRefusal(origin: string): void {
    this.emit(WebViewEventKind.PopUpRefused, { [Resources.originField]: origin });
  }

  public notePopUpUse(origin: string): void {
    this.emit(WebViewEventKind.PageUsed, { [Resources.originField]: origin, [Resources.isPopUpField]: true });
  }

  public setFiltered(isFiltered: boolean): boolean {
    if (Object.isNull(this.filtering.declaration))
      return false;
    this.filtering.setFiltered(isFiltered);
    return true;
  }

  public get needsNetworkReopen(): boolean {
    return !Object.isNull(this.pendingNetworkUnload) || (!this.isControlled && (!Object.isNull(this.networkDocument) || !Object.isNull(this.pendingNetworkOrigin))) || this.local.requiresReopen(this.policy);
  }

  public get unsavedPdfReason(): string | null {
    return this.pdfRefusal;
  }

  public get savedPage(): SavedPageFile | null {
    return this.file;
  }

  public get canChooseFile(): boolean {
    return this.declaration.savedPageProfile === this.info.profileKey && !this.isClosed && !this.isControlled && !this.isControlAsked && !this.followsAgentInput();
  }

  public get showsFile(): boolean {
    return !Object.isNull(this.file) && (this.file.access.active || this.knowsFile(this.guest?.getURL()));
  }

  public offerFile(url: string): void {
    this.offeredFile = new SavedPageLocation(url);
  }

  private knowsFile(url: string | undefined): boolean {
    return !Object.isUndefined(url) && this.fileAddresses.has(SavedPageLocation.pageOf(url));
  }

  private shownAddress(url: string): string {
    return !Object.isNull(this.file) && this.knowsFile(url) ? this.file.url + SavedPageLocation.fragmentOf(url) : url;
  }

  private startFile(guest: IWebViewContents, location: SavedPageLocation | string): SavedPageFile {
    this.file?.access.end();
    this.file = new SavedPageFile(guest.id, location);
    this.fileAddresses.add(this.file.access.address);
    return this.file;
  }

  private matchesOpening(url: string, saved: string | null | undefined): boolean {
    return saved === url || !Object.isNullOrUndefined(saved) && !Object.isNull(this.offeredFile)
      && SavedPageLocation.pageOf(saved) === this.offeredFile.display && SavedPageLocation.pageOf(url) === this.offeredFile.display;
  }

  private acceptsFile(url: string, policy: WebViewNavigationPolicy): boolean {
    return !Object.isNull(this.offeredFile) && SavedPageLocation.pageOf(url) === this.offeredFile.display && policy.opensLocal && !Object.isNull(policy.permission) && policy.permission === this.policy.permission
      && !this.isControlAsked && !this.isControlled && this.sites.isOpen;
  }

  public setControlledAsync(isControlled: boolean): Promise<boolean> {
    if (isControlled) {
      this.hasAskedForControl = true;
      this.windowLinks.clear();
      this.linkPress = null;
      this.typedAsk = null;
      this.waitingControls += 1;
    }
    this.replacementNetwork = null;
    this.controlled = this.controlled.then(() => this.changeControlAsync(isControlled)).finally(() => {
      if (isControlled)
        this.waitingControls -= 1;
    });
    return this.controlled;
  }

  public openPopUpGuard(key: string): WebViewPrintGuard {
    return this.printGuard.openPopUp(Resources.formatPopUpName(this.info.id), key);
  }

  public closePopUpGuard(guard: WebViewPrintGuard): void {
    this.printGuard.closePopUp(guard);
  }

  public get isShown(): boolean {
    return this.isInView;
  }

  public set isShown(isShown: boolean) {
    this.isInView = isShown;
    this.settlePdfWaits();
  }

  private async changeControlAsync(isControlled: boolean): Promise<boolean> {
    const guest = this.guest;
    const blank = isControlled && this.needsNetworkReopen ? this.networkBlank : null;
    const canTake = (): boolean => Object.isNull(blank) ? !this.needsNetworkReopen : blank === this.networkBlank && blank();
    if (isControlled && (!canTake() || this.permissions.holdsDevices || this.showsFile || !Object.isNull(this.offeredFile)))
      return false;
    this.pdfRefusal = isControlled && !Object.isNull(guest) && this.frameSessions.holdsPdf ? await this.readPdfRefusalAsync(guest) : null;
    if (!Object.isNull(this.pdfRefusal))
      return false;
    if (isControlled !== this.isControlAsked) {
      this.local.leaveSignIn();
      this.menu.clear();
      this.forgetLinkPress();
    }
    if (!isControlled)
      this.markControlled(false);
    this.isControlAsked = isControlled;
    if (isControlled) {
      this.boxes.end();
      this.popUpBoxes?.end();
      this.stuckPage.end();
      this.permissions.noteControl();
      this.signIns?.end();
      this.securityKey.end();
    }
    this.takeDrops();
    if (isControlled && this.isPdf && !this.isPdfHidden)
      this.hidePdf();
    this.skipWorkers(isControlled);
    this.isControlPending = isControlled;
    let isHeld = await this.printGuard.setControlledAsync(isControlled);
    if (isControlled && isHeld && (!canTake() || !this.privacyGuard.skipsWorkers
      || !Object.isNull(blank) && (Object.isNull(guest) || !this.finishNetworkBlank(guest)))) {
      isHeld = false;
      await this.printGuard.setControlledAsync(false);
    }
    if (!isHeld)
      this.skipWorkers(false);
    if (isControlled) {
      this.markControlled(isHeld);
      this.isControlAsked = isHeld;
      this.takeDrops();
      this.endPendingControl(isHeld);
    }
    return isHeld;
  }

  private finishNetworkBlank(guest: IWebViewContents): boolean {
    try {
      const history = guest.readHistory();
      for (let i = history.entries.length - 1; i > history.index; i -= 1)
        guest.removeHistoryEntry(i - history.index);
      for (let i = history.index; i > 0; i -= 1)
        guest.removeHistoryEntry(-1);
      if (guest.canGoBack() || guest.canGoForward() || !this.networkBlank?.())
        return false;
    }
    catch {
      return false;
    }
    this.networkDocument = null;
    this.pendingNetworkOrigin = null;
    this.networkBlank = null;
    return true;
  }

  private endPendingControl(isHeld: boolean): void {
    this.isControlPending = false;
    if (!isHeld && this.isPdfHidden && this.pdfViewer.isWaiting) {
      this.isPdfHidden = false;
      this.reportState();
    }
    this.settlePdfWaits();
  }

  private skipWorkers(isSkipped: boolean): void {
    this.frameSessions.skipWorkers(isSkipped, this.enabledDomains.has(Resources.networkDomain));
  }

  private async readPdfRefusalAsync(guest: IWebViewContents): Promise<string | null> {
    const abort = new AbortController();
    const late = this.waitAsync(Resources.unsavedPdfTimeout, abort.signal).then(() => this.frameSessions.holdsPdf ? null : false, () => false);
    const isUnsaved = await Promise.race([this.frameSessions.hasUnsavedPdfAsync(guest), late]);
    abort.abort();
    if (Object.isNull(isUnsaved))
      return Resources.silentPdf;
    return isUnsaved ? Resources.unsavedPdf : null;
  }

  private takeDrops(): void {
    if (this.declaration.fileUploads)
      this.frameSessions.takeFiles(this.guest, !this.isControlAsked);
  }

  private markControlled(isControlled: boolean): void {
    if (this.isControlled === isControlled)
      return;
    this.isControlled = isControlled;
    this.emit(WebViewEventKind.Controlled, { [Resources.isControlledField]: isControlled });
  }

  public navigateAsync(asked: string, isOpening: boolean = false, policy: WebViewNavigationPolicy = this.policy, countsAsPress: boolean = false,
    keepsAsking: boolean = false, opensLocal: boolean = false, lead: WebViewPageLead | null = null, isTyped: boolean = false, link: (() => boolean) | null = null): Promise<JsonObject | null> {
    this.leaveLink();
    const url = this.check.takesLogins ? WebViewLogins.withoutLogin(asked) : asked;
    if (keepsAsking) {
      this.permissions.noteControl();
      this.typedAsk = null;
    }
    if (isOpening)
      this.hasOpening = true;
    else
      this.askedCount += 1;
    if (isTyped && countsAsPress && !isOpening && !keepsAsking && Object.isNull(lead) && !this.isControlAsked && this.waitingControls === 0)
      this.typedAsk = this.askedCount;
    if (!this.sites.isOpen && Resources.webViewSchemes.includes(URL.parse(url)?.protocol ?? String.empty))
      return this.holdSiteAsync().then(() => this.isClosed ? null : OpenWebView.started());
    if (!isOpening && url === Resources.blankPage)
      this.leaveSite();
    lead?.note(url);
    const opensNames = opensLocal && Object.isNull(lead) && (countsAsPress || !keepsAsking || isOpening && this.matchesOpening(url, this.saved?.history.currentUrl));
    const opening = policy.openingLocal(opensLocal || !Object.isNull(lead), opensNames)
      .ledBy(lead, keepsAsking && !Object.isNull(lead)).signingIn(url === asked ? null : asked);
    return this.loadAskedAsync(url, isOpening, opening, isOpening ? this.loadedAsk : this.askedCount, countsAsPress,
      countsAsPress && !keepsAsking && !this.isControlAsked ? this.permissions.controlCount : null, null, link);
  }

  private async loadAskedAsync(url: string, isOpening: boolean, policy: WebViewNavigationPolicy, ask: number,
    countsAsPress: boolean, controls: number | null, again: WebViewLoadAgain | null = null, link: (() => boolean) | null = null): Promise<JsonObject | null> {
    if (this.isClosed)
      return null;
    if (isOpening && this.isStarted)
      return OpenWebView.started();
    const passed = isOpening && !Object.isNull(this.guest) && this.passed?.guest === this.guest ? this.passed.waiting : null;
    const empty = this.startsAnew(url, ask) ? this.guest : null;
    if (!Object.isNull(empty) && (this.isReady || !Object.isNull(this.documentReady)))
      this.renew(empty, url);
    if (Object.isNull(this.guest) || this.isSavedPending || !Object.isNull(passed) || !Object.isNull(empty)) {
      const request = new WebViewNavigationRequest(url, isOpening, policy, ask, countsAsPress, controls, again, link);
      (passed ?? this.waiting).push(request);
      this.asked.resolve(policy);
      return request.answered;
    }
    this.lookupCount += 1;
    const navigations = this.navigationCount;
    const opening = await this.reachOpeningAsync(url, policy, !Object.isNull(link));
    const network = opening instanceof WebViewLocalGrant ? opening : null;
    const reach = opening instanceof WebViewLocalGrant ? WebViewReach.Reached : opening;
    const isAllowed = reach === WebViewReach.Reached && (this.acceptsFile(url, policy) || this.permits(url, policy));
    const isOvertaken = (): boolean => isOpening && this.isStarted || ask < this.loadedAsk;
    const page = this.guest;
    const leaving = !isAllowed || Object.isNull(page) || isOvertaken() ? null : this.leavesAsync(page, url, policy, countsAsPress, OpenWebView.readMove(page, url));
    const leaves = this.leaveCount;
    const left = isAllowed && (Object.isNull(leaving) || await leaving);
    const location = this.acceptsFile(url, policy) ? this.offeredFile : null;
    const allows = left && (!url.startsWith(Resources.fileProtocol) || !Object.isNull(location))
      && (Object.isNull(network) || Object.isNull(link) || link() && this.askedCount === ask && !this.isStarted && this.canOpenNetwork(policy.openingLocal(true)));
    const guest = this.guest;
    if (!allows || this.isClosed || Object.isNull(guest)) {
      this.endLookup();
      if (allows)
        return this.loadAskedAsync(url, isOpening, policy, ask, countsAsPress, controls, again);
      return isOvertaken() ? OpenWebView.started() : this.answerRefusal(url, policy, reach);
    }
    if (isOvertaken()) {
      this.endLookup();
      if (!Object.isNull(leaving) && this.navigationCount === navigations && this.leaveCount === leaves) {
        this.stayBoxes();
        this.focus.noteStop(guest);
      }
      return OpenWebView.started();
    }
    if (this.startedForAnother(url, ask)) {
      this.endLookup();
      this.renew(guest, null);
      const request = new WebViewNavigationRequest(url, isOpening, policy, ask, countsAsPress, controls, again);
      this.waiting.push(request);
      return request.answered;
    }
    this.loadedAsk = ask;
    this.isStarted = true;
    this.isEmpty &&= url === Resources.blankPage;
    this.isSavedPending = false;
    const behind = countsAsPress && this.hasOpening ? this.saved : null;
    this.saved = null;
    this.isCrashed = false;
    this.navigationCount += 1;
    this.endLookup();
    const load = Object.isNull(again) ? this.loads.take() : again.load;
    const named = this.startLoad(guest, countsAsPress, () => {
      this.loadingPolicy = policy;
      this.expectLocal(url, policy, network);
      if (!Object.isNull(location)) {
        const file = this.startFile(guest, this.offeredFile === location ? location : location.display);
        this.askedLoad = null;
        this.downloads.expect(null);
        this.permissions.expect(null, null);
        void guest.loadURL(file.access.address + SavedPageLocation.fragmentOf(url)).catch(() => undefined);
        return;
      }
      this.file?.access.end();
      this.askedLoad = new WebViewAskedLoad(guest, url, policy, this.navigationCount, network);
      this.downloads.expect(countsAsPress ? this.askedLoad : null);
      this.permissions.expect(this.askedLoad, controls);
      if (url === Resources.blankPage && !isOpening && Object.isNull(policy.lead) && (!Object.isNull(this.networkDocument) || !Object.isNull(this.pendingNetworkOrigin)))
        this.loadNetworkBlank(guest);
      else if (Object.isNull(behind) || guest.getURL().length > 0)
        void guest.loadURL(policy.loadedUrl(url), policy.lead?.form).catch(() => undefined);
      else
        void this.loadOverAsync(guest, this.prepareFileHistory(guest, behind.leadTo(url), url)[0], policy.loadedUrl(url));
    }, load, !Object.isNullOrUndefined(policy.lead?.form));
    const answered = this.loadOver === this.navigationCount ? load : named;
    const failure = this.isAttached ? null : await this.attachAsync(guest);
    if (!Object.isNull(failure) && this.guest === guest)
      this.loseUnlessEnding(guest, failure);
    return OpenWebView.started(answered);
  }

  private loadNetworkBlank(guest: IWebViewContents): void {
    const documents = this.documentCount;
    const navigation = this.navigationCount;
    const ask = this.askedCount;
    const action = this.actionCount;
    let completed = false;
    this.networkBlank = () => completed && this.documentCount === documents + 1 && this.navigationCount === navigation
      && this.askedCount === ask && this.actionCount === action && this.isBound(guest) && !this.isClosed && !guest.isDestroyed()
      && Object.isNull(this.pendingNetworkUnload) && !this.isNavigating && guest.getURL() === Resources.blankPage;
    void guest.loadURL(Resources.blankPage).then(() => {
      completed = true;
    }, () => undefined);
  }

  private startsAnew(url: string, ask: number): boolean {
    return this.isEmpty && (this.isShown || this.isTypedHere(ask)) && Object.isUndefined(this.committedUrl) && this.sound.needsNewStart(url);
  }

  private isTypedHere(ask: number | null): boolean {
    return this.isSelected && !Object.isNull(ask) && this.typedAsk === ask;
  }

  private startedForAnother(url: string, ask: number): boolean {
    return this.isStartHidden && !this.isShown && Object.isUndefined(this.committedUrl) && !(this.isTypedHere(ask) && this.sound.startsByItself(url));
  }

  private renew(guest: IWebViewContents, url: string | null): void {
    this.startAddress = url;
    this.isStartHidden = !Object.isNull(url) && !this.isShown;
    this.unbind(guest);
    this.input(Resources.inputRenewKind);
  }

  private async loadOverAsync(guest: IWebViewContents, history: WebViewHistory, url: string): Promise<void> {
    const count = this.navigationCount;
    this.restored = history.entries.map(t => t.url);
    this.loadOver = count;
    try {
      await guest.restoreHistoryAsync(new WebViewHistory(history.entries.map((t, i) => i === history.index ? { ...t, url } : t), history.index));
    }
    catch (error) {
      if (this.navigationCount !== count || !this.isBound(guest) || guest.isDestroyed() || guest.getURL().length > 0)
        return;
      this.log(Resources.formatWebViewSessionNotBehind(this.info.module, this.info.id, String(error)));
      await this.loadNewestAsync(guest, url);
    }
    finally {
      if (this.loadOver === count)
        this.loadOver = null;
    }
  }

  private async loadNewestAsync(guest: IWebViewContents, url: string, form?: WebViewSentForm | null): Promise<void> {
    let loading: Promise<void> = Promise.resolve();
    this.loads.run(this.loads.newest, () => {
      loading = guest.loadURL(url, form);
    });
    await loading.catch(() => undefined);
  }

  private startLoad(guest: IWebViewContents, isPersons: boolean, start: () => void, load: number | null | undefined, sendsForm: boolean): number | null {
    const run = (): boolean => this.loads.run(load, start);
    this.stuckPage.end();
    this.leaveLink();
    this.pendingLoad = new WebViewPendingLoad(run, sendsForm);
    const isNamed = run();
    if (isPersons && guest.getURL().length > 0 && !guest.sharesProcess())
      void this.replaceStuckPageAsync(guest);
    return isNamed ? load ?? null : null;
  }

  private async replaceStuckPageAsync(guest: IWebViewContents): Promise<void> {
    if (!await this.stuckPage.holdsLoadAsync(guest, () => this.isLoadHeld(guest)) || guest.sharesProcess())
      return;
    this.log(Resources.formatWebViewStuckPageEnded(this.info.id));
    await this.endProcessAsync(guest);
    this.loadAfterProcess(guest);
  }

  private endProcessAsync(guest: IWebViewContents): Promise<void> {
    const replacing = Promise.withResolvers<void>();
    this.replacing = replacing;
    this.askedLoad = null;
    this.forgetStoppedLoad(guest);
    this.leaveLink();
    guest.stop();
    this.file?.access.end();
    guest.endProcess();
    return replacing.promise;
  }

  private loadAfterEnd(guest: IWebViewContents, load: () => void): void {
    if (!this.isBound(guest) || guest.isDestroyed())
      return;
    this.isCrashed = false;
    this.navigationCount += 1;
    this.leaveBoxes(true, null);
    load();
  }

  private loadShownAgain(guest: IWebViewContents): void {
    this.reload(guest, guest.getURL(), this.personPolicy, false, this.local.networkPage);
  }

  public endDevicesAsync(origin: string | null, permissions: readonly WebViewPermission[], readSharing: () => readonly OpenWebView[]): Promise<void> {
    const guest = this.guest;
    if (!this.permissions.takeBack(origin, permissions) || Object.isNull(guest) || guest.isDestroyed())
      return Promise.resolve();
    this.endingDevices ??= this.endPageDevicesAsync(guest, readSharing).finally(() => {
      this.endingDevices = null;
    });
    return this.endingDevices;
  }

  private async endPageDevicesAsync(guest: IWebViewContents, readSharing: () => readonly OpenWebView[]): Promise<void> {
    const ended: JsonObject = { [Resources.originField]: guest.readOrigin(), [Resources.permissionsField]: [...this.permissions.heldDevices] };
    const documents = this.documentCount;
    const hasLeft = (): boolean => !this.permissions.holdsDevices || this.documentCount !== documents;
    const isStuck = (): boolean => !hasLeft() && this.isBound(guest) && !guest.isDestroyed();
    if (guest.sharesProcess())
      await this.stuckPage.freeAsync(guest, Resources.pageReplacementTimeout);
    const isReplaced = isStuck() && await (this.isLoadOver(guest) ? this.replacePageAsync(guest) : this.replacement.replaceAsync(guest, () => false, null));
    if (!isReplaced && isStuck())
      await this.endDevicesProcessAsync(guest, readSharing());
    if (isReplaced || hasLeft())
      this.emit(WebViewEventKind.DevicesEnded, ended);
  }

  private replacePageAsync(guest: IWebViewContents): Promise<boolean> {
    const load = this.loads.take();
    this.navigationCount += 1;
    this.askedLoad = null;
    const count = this.navigationCount;
    let isOvertaken = false;
    this.replacementNetwork = this.local.networkPage;
    return this.replacement.replaceAsync(guest, () => !isOvertaken && this.navigationCount === count, () => {
      isOvertaken = !this.isLoadOver(guest);
      if (isOvertaken)
        return;
      this.leaveBoxes(true, null);
      this.startLoad(guest, false, () => {
        this.loadingPolicy = this.personPolicy;
        this.expectLocal(guest.getURL(), this.ledAgain(guest.getURL(), this.personPolicy), this.local.networkPage);
        if (!this.isFormPage)
          return guest.reload();
        this.loads.expectReload(load);
        guest.executeJavaScriptInIsolatedWorld(Resources.scrollBackWorld, [{ code: Resources.reloadScript }]).catch(() => undefined);
      }, load, this.isFormPage);
    });
  }

  private async endDevicesProcessAsync(guest: IWebViewContents, sharing: readonly OpenWebView[]): Promise<void> {
    this.log(Resources.formatWebViewDevicesPageEnded(this.info.id));
    const ending = Promise.withResolvers<void>();
    this.endingPage = ending;
    void this.endProcessAsync(guest);
    const settled = ending.promise.then(() => new Promise<void>(resolve => setImmediate(resolve)));
    for (const other of sharing)
      void other.followProcessEndAsync(settled);
    await settled;
    this.endingPage = null;
    this.replacing = null;
    if (this.isCrashed)
      this.loadAfterProcess(guest);
  }

  private loadAfterProcess(guest: IWebViewContents): void {
    const load = this.pendingLoad;
    const run = load?.run ?? null;
    if (load?.sendsForm === true || (Object.isNull(run) && this.isFormPage))
      this.emit(WebViewEventKind.Crashed);
    else
      this.loadAfterEnd(guest, run ?? ((): void => this.loadShownAgain(guest)));
  }

  private isLoadOver(guest: IWebViewContents): boolean {
    this.forgetStoppedLoad(guest);
    return Object.isNull(this.pendingLoad);
  }

  private forgetStoppedLoad(guest: IWebViewContents): void {
    if (!guest.isLoadingMainFrame())
      this.pendingLoad = null;
  }

  private async followProcessEndAsync(settled: Promise<void>): Promise<void> {
    const guest = this.guest;
    if (Object.isNull(guest) || this.isCrashed || !Object.isNull(this.replacing))
      return;
    this.forgetStoppedLoad(guest);
    const replacing = Promise.withResolvers<void>();
    this.replacing = replacing;
    const hasEnded = await Promise.race([replacing.promise.then(() => true), settled.then(() => false)]);
    if (this.replacing === replacing)
      this.replacing = null;
    if (hasEnded)
      this.loadAfterProcess(guest);
  }

  private isLoadHeld(guest: IWebViewContents): boolean {
    return guest.isLoadingMainFrame() && (Object.isNull(this.pageLoad) || this.pageLoad.id === this.answeredPage);
  }

  public actAsync(action: WebViewAction, policy: WebViewNavigationPolicy = this.policy, isPersons: boolean = false): Promise<JsonObject | null> {
    this.leaveLink();
    const asked = this.askedCount;
    const links = this.followedLinks;
    this.actionCount += 1;
    return this.actUnlessOvertakenAsync(new WebViewAskedAction(action, policy, isPersons, this.actionCount, () => this.loadedAsk > asked || this.followedLinks !== links));
  }

  public openUntrusted(question: string): boolean {
    if (this.isControlAsked || this.certificates?.accept(question) !== true)
      return false;
    void this.actAsync(WebViewAction.Reload, this.personPolicy, true);
    return true;
  }

  private async actUnlessOvertakenAsync(ask: WebViewAskedAction): Promise<JsonObject | null> {
    const { action, policy, isPersons } = ask;
    const contents = this.guest;
    if (Object.isNull(contents) || contents.isDestroyed())
      return null;
    this.downloads.expect(null);
    this.permissions.expect(null, null);
    switch (action) {
      case WebViewAction.Back:
        return this.moveAsync(contents, ask, -1, () => contents.goBack());
      case WebViewAction.Forward:
        return this.moveAsync(contents, ask, 1, () => contents.goForward());
      case WebViewAction.Reload:
        if (!this.isCrashed && isPersons && !Object.isNull(this.file) && this.knowsFile(contents.getURL()))
          return this.reopenFileAsync(contents, ask, this.file, contents.getURL(), null);
        return this.isCrashed ? OpenWebView.noHistory()
          : this.startAskedAsync(contents, ask, null, () => contents.getURL(), (url, network) => this.reload(contents, url, policy, isPersons, network));
      default: {
        const isSignInEnded = this.signIns?.end() === true;
        const isAskEnded = this.endAsk();
        if (!contents.isLoading()) {
          if (!isAskEnded && !isSignInEnded)
            return OpenWebView.noHistory();
          this.stayBoxes();
          return OpenWebView.started();
        }
        this.navigationCount += 1;
        this.stayBoxes();
        this.stuckPage.end();
        contents.stop();
        return OpenWebView.started();
      }
    }
  }

  private reload(contents: IWebViewContents, url: string, policy: WebViewNavigationPolicy, isPersons: boolean,
    network: WebViewLocalGrant | null = null): JsonObject {
    const isFormLeft = this.isFormPage && this.isNavigating;
    if (isFormLeft && this.isControlAsked && !isPersons)
      return OpenWebView.noHistory();
    this.navigationCount += 1;
    if (isFormLeft)
      contents.stop();
    const isFormLoading = this.isFormPage && !this.isNavigating && contents.isLoading();
    const load = this.startLoad(contents, isPersons, () => {
      this.loadingPolicy = policy;
      this.expectLocal(url, policy.ledBy([this.pageLead, this.shownLead].find(t => t?.isAt(url)) ?? null), network);
      contents.reload();
    }, this.loads.take(), this.isFormPage);
    if (!isFormLoading && contents.isLoading())
      return OpenWebView.started(load);
    this.endUnstartedLoad(contents);
    if (this.isControlAsked && !isPersons)
      return OpenWebView.noHistory();
    const later = this.loads.take();
    void this.sendFormAgainAsync(contents, url, policy, isPersons, later);
    return OpenWebView.started(later);
  }

  private endAsk(): boolean {
    if (this.lookupCount + this.pendingCount === 0 && !this.waiting.some(t => t.isWaiting && !(t.isOpening && this.isSavedPending)))
      return false;
    this.askedCount += 1;
    this.loadedAsk = this.askedCount;
    return true;
  }

  private async sendFormAgainAsync(guest: IWebViewContents, url: string, policy: WebViewNavigationPolicy, isPersons: boolean, load: number): Promise<void> {
    const documents = this.documentCount;
    const isStillShown = (): boolean => this.isBound(guest) && !guest.isDestroyed() && this.documentCount === documents && guest.getURL() === url;
    if (!await this.boxes.askToSendAgainAsync(guest.readOrigin()) || !isStillShown())
      return;
    const leaving = this.leavesAsync(guest, url, policy, isPersons, null, true);
    const asks = this.leaveCount;
    const navigations = this.navigationCount;
    const leaves = await leaving;
    if (this.leaveCount !== asks || this.navigationCount !== navigations)
      return;
    if (!leaves || this.lookupCount > 0 || !isStillShown())
      return this.endUnstartedLoad(guest);
    this.navigationCount += 1;
    this.startLoad(guest, false, () => {
      this.isFormSentAgain = isPersons;
      this.loads.expectReload(load);
      guest.executeJavaScriptInIsolatedWorld(Resources.scrollBackWorld, [{ code: Resources.reloadScript }]).catch((error: unknown) => {
        if (this.documentCount !== documents || this.isNavigating)
          return;
        this.log(Resources.formatWebViewFormNotSentAgain(this.info.id, String(error)));
        this.endUnstartedLoad(guest);
      });
    }, load, true);
  }

  private endUnstartedLoad(guest: IWebViewContents): void {
    if (!this.isBound(guest) || guest.isDestroyed())
      return;
    this.isFormSentAgain = false;
    this.loads.expectReload(null);
    this.stuckPage.end();
    this.endNavigation();
    this.local.endLoad();
    this.stayBoxes();
    this.focus.noteStop(guest);
  }

  public async sendAsync(call: number, method: string, params: JsonObject, timeoutMilliseconds: number): Promise<WebViewAnswered> {
    if (this.isCrashed || this.isClosed)
      return OpenWebView.fail(call, this.isCrashed ? WebViewFailureKind.Crashed : WebViewFailureKind.Unavailable);
    if (this.needsNetworkReopen || this.showsFile || !Object.isNull(this.offeredFile))
      return OpenWebView.fail(call, WebViewFailureKind.NotAllowed);
    if (method === Resources.focusEmulationMethod)
      return OpenWebView.fail(call, WebViewFailureKind.NotAllowed, Resources.focusEmulationRefused);
    if (!this.declaration.allows(method, params))
      return OpenWebView.fail(call, WebViewFailureKind.NotAllowed);
    const stroke = method === Resources.dispatchKeyEventMethod ? OpenWebView.readStroke(params) : null;
    if (!Object.isNull(stroke) && this.isShortcut(stroke))
      return OpenWebView.fail(call, WebViewFailureKind.ShortcutRefused);
    if (Object.isNull(stroke) ? this.pastesSelection(method, params) : WebViewKeyInput.usesClipboardNumber(params) || WebViewKeyInput.read(params).some(t => WebViewKeyInput.usesClipboard(t)))
      return OpenWebView.fail(call, WebViewFailureKind.ClipboardRefused);
    const isInput = method.startsWith(Resources.inputDomainPrefix);
    this.asked.resolve(this.policy);
    const abort = new AbortController();
    let isSent = false;
    return new Promise<WebViewAnswered>(resolve => {
      const finish = (answer: WebViewAnswered): void => {
        this.endings.delete(end);
        this.attachWaits.delete(go);
        abort.abort();
        if (this.inputEndings.delete(end))
          void this.untilKeysDeliveredAsync().then(() => this.pause.leave(this.guest));
        resolve(answer);
      };
      const end = (kind: WebViewFailureKind): void => finish(OpenWebView.fail(call, kind,
        kind !== WebViewFailureKind.PagePaused ? null : isSent ? Resources.pagePausedSent : Resources.pagePausedUnsent));
      const noteSent = (): void => {
        isSent = true;
      };
      const go = (guest: IWebViewContents): void => {
        this.attachWaits.delete(go);
        this.endings.add(end);
        const relay = (): void => {
          if (abort.signal.aborted)
            return;
          if (this.needsNetworkReopen)
            end(WebViewFailureKind.NotAllowed);
          else if (isInput && this.printGuard.isOwed)
            end(WebViewFailureKind.Unavailable);
          else
            this.relay(guest, call, method, params, abort.signal, noteSent, finish);
        };
        const start = (): void => {
          if (abort.signal.aborted)
            return;
          if (method !== Resources.dispatchMouseEventMethod)
            return relay();
          this.pressOrder.takeTurn(new WebViewAgentTurn(this, params[Resources.typeField] === Resources.mouseCommandTypes.mouseDown, relay, () => end(WebViewFailureKind.Unavailable)));
        };
        if (isInput && this.pause.asksFirst)
          void this.pause.askAsync(guest).then(start);
        else
          start();
      };
      this.waitAsync(timeoutMilliseconds, abort.signal).then(() => end(WebViewFailureKind.TimedOut), () => undefined);
      const guest = this.guest;
      if (isInput) {
        this.inputEndings.add(end);
        this.pause.follow(guest);
      }
      if (!Object.isNull(guest) && this.attachWaits.size === 0 && this.takesCalls(guest))
        go(guest);
      else
        this.attachWaits.set(go, end);
    });
  }

  public releaseFocus(): void {
    const guest = this.guest;
    if (!Object.isNull(guest))
      this.focus.release(guest);
  }

  public watchPause(isWatched: boolean): void {
    this.pause.watch(this.guest, isWatched);
  }

  public noteOutsidePress(): void {
    this.dismissal.notePress();
    this.input(Resources.inputPressKind);
  }

  public watchDismissal(watch: number | null): void {
    this.dismissal.follow(watch);
  }

  public watchLink(isWatched: boolean): void {
    this.link.follow(isWatched);
    this.hearTargets(this.guest);
  }

  public deliverPress(event: IWebViewMouseEvent): void {
    this.pressOrder.relay(this, event);
  }

  public async sendMouseAsync(event: IWebViewMouseEvent, source: IWebViewSentInput | null): Promise<void> {
    const guest = this.guest;
    if (Object.isNull(guest))
      return;
    const sent = this.mouseReports.expect(event, source);
    const ended = guest.sendMouseEvent(event, this.magnify.scale);
    if (event.type === Resources.mouseUpType)
      this.askRefocus(guest);
    if (await ended)
      this.mouseReports.forget(sent);
  }

  public async judgeRequestAsync(request: IWebViewRequest, keepNetworkCheck?: (check: () => boolean) => void): Promise<IWebViewRequestAnswer> {
    const guest = this.guest;
    if (!Object.isUndefined(request.method) && !Resources.methodsWithoutBody.includes(request.method))
      this.sending.add(request.id);
    const isRedirect = this.redirects.has(request.id);
    if (this.pdfViewer.takesRequest(request, isRedirect)) {
      if (Object.isNullOrUndefined(request.frame?.parent?.parent))
        this.notePdf();
      return { cancel: !await this.admitsPdfAsync(request) };
    }
    this.frameLoads.noteRequest(request);
    const isPage = request.resourceType === Resources.mainFrameResource;
    const isFrame = request.resourceType === Resources.subFrameResource;
    const refuse = this.prepareRefusal(request);
    if (isRedirect && this.local.hasReturnedForm(request.id) && request.method !== Resources.getMethod)
      return { cancel: true };
    if (isPage && !isRedirect && request.url === Resources.processStartPage)
      return { cancel: true };
    if (isPage && (!isRedirect || this.askedLoad?.owns(request.id)) && this.askedLoad?.takesRequest(request) === false)
      this.askedLoad = null;
    if (isPage && (!isRedirect || this.pageLoad?.id === request.id)) {
      this.pageLoad = request;
      this.pendingLoad?.noteRequest(request.method);
      this.focus.noteRequest(request.id);
      this.printGuard.noteLeave(request.id);
    }
    if (!isPage && this.commit.isPending) {
      const page = this.local.pendingPage(request);
      if (!Object.isNull(page) && (!await this.commit.isShownAsync(request) || this.guest !== guest || this.local.networkPage !== page))
        return { cancel: true };
    }
    const link = isPage ? this.networkLink : null;
    const followsLink = !Object.isNull(link) && link === this.askedPage && !isRedirect && request.method === Resources.getMethod
      && this.hasLinkPress() && link.isAt(request.url) && this.canOpenNetwork(this.personPolicy);
    const policy = isPage ? this.findPagePolicy(request, isRedirect) : this.policy;
    const isAdmitted = isFrame && !isRedirect && this.takesAdmittedPage(request);
    const followsOpening = isPage && isRedirect && this.pagePolicies.has(request.id) && this.local.followsNetworkOpening(request)
      && this.canOpenNetwork(policy.openingLocal(true));
    let local = this.local.judge(request, isRedirect, policy);
    let pageReach: WebViewReach | null = null;
    const controls = this.controlled;
    const followsAgent = isPage && (policy.isFromAgent || this.isControlled && this.isControlAsked) && this.offersNetwork
      && (!isRedirect || this.pagePolicies.has(request.id)) && Object.isNull(local) && URL.canParse(request.url) && this.check.allowsNetworkName(new URL(request.url));
    if (followsLink || followsAgent || (followsOpening && Object.isNull(local))) {
      const asking = followsLink ? this.personPolicy : policy.openingLocal(false).ledBy(null);
      const opening = await this.reachOpeningAsync(request.url, asking);
      const hasLostGrant = opening instanceof WebViewLocalGrant && (controls !== this.controlled
        || (followsLink && (this.networkLink !== link || !this.canOpenNetwork(asking))));
      if (this.pageLoad !== request || this.guest !== guest || (isRedirect && !this.pagePolicies.has(request.id)) || hasLostGrant) {
        this.endRequest(request.id);
        return { cancel: true };
      }
      if (opening instanceof WebViewLocalGrant) {
        this.expectGrant(request.url, asking, opening);
        local = this.local.judge(request, false, asking);
      }
      else
        pageReach = opening;
    }
    if (!Object.isNull(link) && this.networkLink === link)
      this.networkLink = null;
    const network = this.local.networkGrant(request);
    const reach = isAdmitted ? WebViewReach.Reached
      : this.admits(request, policy, local) ? pageReach ?? await this.connectAsync(request.url, policy, isPage || isFrame, local, request) : WebViewReach.Refused;
    const allows = isAdmitted || reach === WebViewReach.Reached && this.admits(request, isPage ? policy : this.policy, local);
    if (this.guest !== guest || !allows || !this.keepsNetworkAccess(request, network)) {
      this.endRequest(request.id);
      if (this.guest === guest)
        this.refuseLoad(request, isRedirect, reach, () => this.mayReach(request.url, policy, local));
      return { cancel: true };
    }
    if (isPage) {
      this.pagePolicies.set(request.id, policy);
      policy.lead?.note(request.url);
      this.pageLead = policy.lead;
      if (policy.lead?.isFromAnotherSite === true && !Object.isNull(this.check.findLocalOrigin(request.url)))
        this.led.note(request.url);
      this.filtering.startLoad(request);
    }
    const [answer] = await Promise.all([
      isAdmitted ? { cancel: false } : this.filtering.judgeAsync(request, () => this.readPageAsync(guest, request), t => this.frameCommits.isShownAsync(t.frameTreeNodeId, request)),
      isPage && !Object.isNull(guest) && this.pageLoad?.id === request.id ? this.preparePageAsync(guest, request, isRedirect) : undefined,
      isPage ? this.focus.pendingRelease : undefined
    ]);
    if (!answer.cancel && this.guest === guest && !this.check.isOwnEndpoint(request.url) && this.keepsNetworkAccess(request, network)
      && (isAdmitted || this.admits(request, isPage ? policy : this.policy, local))) {
      if (!Object.isNull(network))
        keepNetworkCheck?.(() => this.guest === guest && !this.isClosed && this.keepsNetworkAccess(request, network));
      return answer;
    }
    this.endRequest(request.id);
    this.endRefusedLoad(request.id);
    if (!answer.cancel)
      refuse();
    return { cancel: true };
  }

  public prepareRefusal(request: IWebViewRequest): () => void {
    const guest = this.guest;
    const isRedirect = this.redirects.has(request.id);
    return () => {
      if (this.guest !== guest || !this.check.usesPort(request.url) || (request.resourceType === Resources.mainFrameResource && this.pageLoad?.id !== request.id))
        return;
      this.endRequest(request.id);
      this.refuseLoad(request, isRedirect, WebViewReach.Refused, () => false);
    };
  }

  public findLead(request: IWebViewRequest): WebViewPageLead | null {
    return request.resourceType === Resources.mainFrameResource && !Object.isNull(this.check.findLocalOrigin(request.url)) ? this.pagePolicies.get(request.id)?.lead ?? null : null;
  }

  public bindWindowLink(check: () => boolean): (() => boolean) | null {
    if (this.isStarted || this.hasOpening || this.isSavedPending || this.askedCount !== 0 || this.hasAskedForControl || this.relays !== 0
      || !this.canOpenNetwork(this.personPolicy))
      return null;
    const controls = this.controlled;
    const relays = this.relays;
    const documents = this.documentCount;
    return () => controls === this.controlled && relays === this.relays && documents === this.documentCount && check();
  }

  public takeWindowLink(id: string, url: string, origin: string | null): (() => boolean) | null {
    const check = this.windowLinks.get(id);
    this.windowLinks.delete(id);
    return Object.isUndefined(check) || !check(url, origin) ? null : () => check(url, origin);
  }

  public takeForm(id: string, url: string): WebViewKeptForm | null {
    return this.sentForms.take(id, url, this.now());
  }

  public async judgeResponseAsync(request: IWebViewRequest): Promise<IWebViewResponseAnswer> {
    this.sending.delete(request.id);
    if (WebViewPdfViewer.isOwnRequest(request))
      return { cancel: false };
    this.pdfViewer.noteResponse(request);
    const guest = this.guest;
    const needsRule = request.resourceType === Resources.mainFrameResource && !Object.isNull(guest) && !WebViewPdfViewer.isDocument(request);
    this.printGuard.endLeave(request.id);
    const ruled = needsRule ? this.printGuard.coversNextPageAsync(guest) : Promise.resolve(true);
    if (!await this.allowsResponseAsync(request, ruled))
      return { cancel: true };
    if (await ruled)
      return { cancel: false };
    this.log(Resources.formatWebViewPageWithoutDialogs(this.info.id));
    return { cancel: false, responseHeaders: WebViewPrintGuard.withoutDialogs(request.responseHeaders ?? {}) };
  }

  private async preparePageAsync(guest: IWebViewContents, request: IWebViewRequest, isRedirect: boolean): Promise<void> {
    const url = request.url;
    if (this.privacyGuard.mayRunOldScript(guest, url, isRedirect)) {
      await this.privacyGuard.waitForScriptsAsync();
      if (this.guest !== guest || this.pageLoad?.id !== request.id)
        return;
    }
    if (this.privacyGuard.mayRunOldScript(guest, url, isRedirect)) {
      this.log(Resources.formatWebViewSessionRenewed(this.info.id));
      guest.debugger.detach();
    }
    await this.privacyGuard.prepareAsync(guest, url, this.enabledDomains.has(Resources.networkDomain), isRedirect);
  }

  public async allowsResponseAsync(request: IWebViewRequest, ruled: Promise<boolean> = Promise.resolve(true)): Promise<boolean> {
    const guest = this.guest;
    const policy = this.pagePolicies.get(request.id);
    const refuse = this.prepareRefusal(request);
    const isRedirect = this.redirects.delete(request.id);
    const isPage = request.resourceType === Resources.mainFrameResource;
    const local = this.local.find(request);
    const network = this.local.networkGrant(request);
    const isCurrent = (): boolean => this.keepsNetworkAccess(request, network) && (!isPage || (Object.isUndefined(policy)
      ? this.check.allowsNavigation(request.url, this.policy.origins, false)
      : this.permits(request.url, policy, local)));
    if (!Resources.redirectStatuses.includes(request.statusCode ?? 0))
      this.endAskedLoad(request.id);
    this.answering.add(request.id);
    await ruled;
    const reach = await this.reachAllowedAsync(request, local);
    if (this.guest !== guest || reach !== WebViewReach.Reached || !isCurrent()) {
      this.pagePolicies.delete(request.id);
      this.answering.delete(request.id);
      if (this.guest === guest)
        this.refuseLoad(request, isRedirect, reach, () => isCurrent() && this.mayLookUp(request.url, this.policy, local));
      return false;
    }
    if (!Object.isNull(guest))
      await this.filtering.injectAsync(guest, request);
    const isForward = Resources.redirectStatuses.includes(request.statusCode ?? 0);
    const allowed = this.guest === guest && isCurrent();
    if (!allowed || (!isForward && !Resources.signInStatuses.includes(request.statusCode ?? 0)))
      this.pagePolicies.delete(request.id);
    if (this.answering.delete(request.id) && allowed) {
      if (!isForward)
        this.startCommit(request);
      else if (isPage)
        this.local.noteForward(request);
    }
    if (!allowed)
      refuse();
    return allowed;
  }

  public allowsIconRequest(request: IWebViewRequest): boolean {
    return request.resourceType !== Resources.mainFrameResource && request.resourceType !== Resources.subFrameResource
      && this.favicon.allowsRequest(request.url, request.ip);
  }

  private startCommit(request: IWebViewRequest): void {
    const guest = this.guest;
    const frame = request.frame ?? null;
    if (Resources.statusesWithoutPage.includes(request.statusCode ?? 0)) {
      this.keepShownPage(request.id);
      this.endFrameRequest(request.id);
      return;
    }
    if (request.resourceType === Resources.subFrameResource)
      this.local.noteFrameResponse(request);
    this.formGuard.noteAnswer(request);
    if (request.resourceType === Resources.mainFrameResource) {
      this.answeredPage = request.id;
      this.local.noteAnswer(request.id);
      this.local.noteProvider(request);
    }
    if (Object.isNull(guest) || !guest.isLoading())
      return;
    if (request.resourceType === Resources.mainFrameResource)
      this.commit.start(request);
    else if (request.resourceType === Resources.subFrameResource && !Object.isNull(frame))
      this.frameCommits.start(frame.frameTreeNodeId, request, guest.readFrameIds());
  }

  private endFrameCommit(guest: IWebViewContents, processId: number, routingId: number): void {
    const frame = this.isBound(guest) ? guest.readFrameId(processId, routingId) : null;
    if (!Object.isNull(frame))
      this.frameCommits.end(frame);
  }

  private noteFrameDocument(guest: IWebViewContents, processId: number, routingId: number): void {
    if (!this.isBound(guest))
      return;
    this.frameLoads.noteDocument(guest.readFrameId(processId, routingId));
    if (this.pdfViewer.isWaiting && this.isLoading(guest))
      this.reportState();
  }

  private endFrameLoad(guest: IWebViewContents, processId: number, routingId: number): void {
    if (this.isBound(guest))
      this.frameLoads.end(guest.readFrameId(processId, routingId));
    void this.endLoadForPdfAsync(guest);
  }

  private endCommits(): void {
    this.stuckPage.end();
    this.printGuard.endLeave();
    this.commit.end();
    this.frameCommits.clear();
  }

  private async readPageAsync(guest: IWebViewContents | null, request: IWebViewRequest): Promise<string | null> {
    return await this.commit.isShownAsync(request) && this.guest === guest ? guest?.getURL() ?? String.empty : null;
  }

  private permitsNetworkGrant(grant: WebViewLocalGrant): boolean {
    if (!this.check.allowsNetworkName(new URL(grant.origin)))
      return false;
    return Object.isNull(grant.approval)
      ? !this.isControlAsked && !this.isControlled && !this.followsAgentInput() && !Object.isNull(this.policy.permission)
      : this.policy.networkSites.get(grant.origin) === grant.approval;
  }

  private keepsNetworkAccess(request: IWebViewRequest, grant: WebViewLocalGrant | null): boolean {
    if (Object.isNull(grant))
      return true;
    if (request.fromCache || !this.local.isCurrent(request, grant) || !this.permitsNetworkGrant(grant)
      || grant instanceof WebViewNetworkDependency && !this.permitsNetworkGrant(grant.page))
      return false;
    if (request.resourceType === Resources.mainFrameResource)
      return true;
    return request.webContentsId === this.guest?.id && !Object.isNull(this.guest)
      && (request.resourceType !== Resources.webSocketResource && !this.local.hasPeers(request) || this.certificates?.isUntrusted(grant.origin) !== true);
  }

  private async reachAllowedAsync(request: IWebViewRequest, local: string | null): Promise<WebViewReach> {
    const ip = request.ip ?? String.empty;
    if (this.local.isNamed(request)) {
      if (String.isNullOrWhitespace(ip))
        return OpenWebView.reachOf(request.resourceType === Resources.webSocketResource);
      const route = await this.readRouteAsync(request.url);
      return route === WebViewReach.Reached ? OpenWebView.reachOf(this.local.reaches(request, [WebViewLocalAddresses.plain(ip)])) : route;
    }
    return OpenWebView.reachOf(await this.reachesPublicAsync(request, ip, local));
  }

  private async reachesPublicAsync(request: IWebViewRequest, ip: string, local: string | null): Promise<boolean> {
    if (this.check.isUnlimited)
      return !this.check.isOwnEndpoint(request.url);
    return String.isNullOrWhitespace(ip) || this.check.allowsConnection(request.url, [...this.policy.origins, ...WebViewLocalAccess.listed(local)], ip)
      || await this.session.resolveProxyAsync(request.url).catch(() => Resources.directProxy) !== Resources.directProxy;
  }

  public noteRedirect(redirect: IWebViewRedirect): void {
    this.redirects.add(redirect.id);
  }

  public noteRequestEnd(requestId: number, isAborted: boolean, isBlocked: boolean = false): void {
    this.file?.access.finish(requestId);
    this.endRequest(requestId, isAborted);
    this.printGuard.endLeave(requestId);
    this.answering.delete(requestId);
    if (isAborted && this.answeredPage !== requestId)
      this.keepShownPage(requestId);
    this.commit.endRequest(requestId);
    this.frameCommits.endRequest(requestId);
    if (isAborted) {
      this.endFrameRequest(requestId);
      this.endAskedLoad(requestId);
    }
    if (isBlocked && this.askedLoad?.owns(requestId))
      this.loadDroppedAgain();
  }

  private endAskedLoad(requestId: number): void {
    if (this.askedLoad?.owns(requestId))
      this.askedLoad = null;
  }

  private noteShown(guest: IWebViewContents, url: string): void {
    if (this.askedLoad?.isAt(url))
      this.askedLoad = null;
    else if (guest.getURL() === url)
      this.askedLoad?.passOver(this.inputCount);
  }

  private loadDroppedAgain(): boolean {
    const load = this.askedLoad;
    if (Object.isNull(load) || !load.isDropped(this.navigationCount))
      return false;
    this.askedLoad = null;
    if (!this.isBound(load.guest) || load.guest.isDestroyed() || !this.permits(load.url, load.policy))
      return false;
    this.log(Resources.formatWebViewLoadDropped(this.info.id));
    if (load.guest.isLoading())
      load.guest.stop();
    this.loadingPolicy = load.policy;
    load.policy.lead?.note(load.url);
    this.expectLocal(load.url, load.policy, load.network);
    void this.loadNewestAsync(load.guest, load.policy.loadedUrl(load.url), load.policy.lead?.form);
    return true;
  }

  private endFrameRequest(requestId: number): void {
    const guest = this.guest;
    if (!Object.isNull(guest) && !guest.isDestroyed())
      this.followFrameLoads(guest, this.frameLoads.endRequest(requestId, guest.readFrameIds()));
  }

  private followFrameLoads(guest: IWebViewContents | null, hasEnded: boolean): void {
    if (hasEnded && !Object.isNull(guest))
      void this.endLoadForPdfAsync(guest);
  }

  public noteDownload(url: string): void {
    this.followFrameLoads(this.guest, this.frameLoads.noteDownload(url));
    const page = this.commit.findLoad(url);
    const frames = this.frameCommits.findFrames(url);
    if (frames.length + Number(!Object.isNull(page)) !== 1)
      return;
    for (const frame of frames)
      this.frameCommits.end(frame);
    if (Object.isNull(page))
      return;
    this.commit.end();
    this.keepShownPage(page);
  }

  private keepShownPage(requestId: number): void {
    const guest = this.guest;
    if (!Object.isNull(guest) && this.pageLoad?.id === requestId) {
      this.stuckPage.end();
      this.endPageLoad(guest);
    }
  }

  private endPageLoad(guest: IWebViewContents): void {
    this.pageLoad = null;
    void this.privacyGuard.noteStopAsync(guest, this.enabledDomains.has(Resources.networkDomain));
  }

  private endRequest(requestId: number, isAborted: boolean = false): void {
    this.pdfViewer.endWait(requestId);
    this.sending.delete(requestId);
    this.pagePolicies.delete(requestId);
    this.redirects.delete(requestId);
    this.local.endRequest(requestId, isAborted);
    this.filtering.endRequest(requestId);
  }

  public async actOnMenuAsync(number: unknown, action: unknown, suggestion: unknown): Promise<boolean> {
    return await this.askMenuAsync(t => this.menu.actAsync(t, number, action, suggestion));
  }

  public async leaveMenuAsync(number: unknown): Promise<boolean> {
    return await this.askMenuAsync(t => this.menu.returnFocusAsync(t, number));
  }

  public paste(): boolean {
    const guest = this.guest;
    if (Object.isNull(guest) || guest.isDestroyed() || this.isControlAsked || this.relayedInputs > 0 || this.isRecent(this.lastRelay))
      return false;
    guest.paste();
    return true;
  }

  private async askMenuAsync(ask: (guest: IWebViewContents) => Promise<boolean>): Promise<boolean> {
    const guest = this.guest;
    return !Object.isNull(guest) && !guest.isDestroyed() && await ask(guest);
  }

  public askNewWindow(url: string): void {
    if (!Resources.webViewSchemes.includes(URL.parse(url)?.protocol ?? String.empty) || !this.takesWindowRequest(url, this.now()))
      return this.refuse(Resources.newWindowRequest);
    this.emit(WebViewEventKind.NewWindowRequested, {
      [Resources.addressField]: url,
      [Resources.hadRecentInputField]: true,
      [Resources.originField]: null,
      [Resources.fromPressField]: true,
      [Resources.fromLinkField]: true
    });
  }

  public holdWheel(isHeld: boolean): void {
    this.wheelZoom.hold(this.guest, isHeld);
  }

  public stepZoom(direction: number): number {
    const steps = Resources.webViewZoomSteps;
    return this.changeZoom(direction > 0
      ? steps.find(t => t > this.zoomFactor) ?? Resources.webViewZoomMaximum
      : steps.findLast(t => t < this.zoomFactor) ?? Resources.webViewZoomMinimum);
  }

  public setZoom(factor: number): number {
    if (factor === 1 || factor === this.zooms.usual)
      this.magnify.end(this.guest);
    return this.changeZoom(factor);
  }

  private changeZoom(factor: number): number {
    const target = Math.min(Math.max(factor, Resources.webViewZoomMinimum), Resources.webViewZoomMaximum);
    if (this.isCrashed || target === this.zoomFactor)
      return this.zoomFactor;
    this.zoomFactor = target;
    this.guest?.setZoomFactor(target);
    this.emit(WebViewEventKind.Zoom, { [Resources.factorField]: target });
    return target;
  }

  public useZooms(zooms: WebViewZooms): number {
    this.zooms = zooms;
    return this.zoomFactor;
  }

  public findAsync(text: string, matchCase: boolean): Promise<JsonObject | null> {
    const guest = this.guest;
    if (Object.isNull(guest))
      return Promise.resolve(null);
    this.endFind();
    if (this.isCrashed)
      return Promise.resolve(OpenWebView.ended());
    if (text.length === 0)
      return Promise.resolve(OpenWebView.found(0, 0));
    const search = { text, matchCase };
    this.search = search;
    return this.requestFindAsync(guest, search, true, true);
  }

  public stepFindAsync(forward: boolean): Promise<JsonObject | null> {
    const guest = this.guest;
    if (Object.isNull(guest))
      return Promise.resolve(null);
    return Object.isUndefined(this.search) ? Promise.resolve(OpenWebView.found(0, 0)) : this.requestFindAsync(guest, this.search, false, forward);
  }

  public refuse(request: string, asker: string | null = null): void {
    this.refusals.note(request, asker ?? this.readPageOrigin(), this.pressCount + this.navigationCount);
  }

  public answerBox(id: number, outcome: WebViewBoxOutcome, text: string, stops: boolean): boolean {
    return this.boxes.receive(id, outcome, text, stops);
  }

  public askFullScreen(request: IWebViewPermissionRequest): void {
    this.fullScreenAskers.add(request.isMainFrame ? null : request.requestingUrl);
    this.isFullScreenAllowed = this.takePress(this.now());
    if (!this.isFullScreenAllowed)
      void this.refusePermissionAsync(Resources.fullScreenPermission, request);
  }

  public async takesCopyAsync(request: IWebViewPermissionRequest): Promise<boolean> {
    const isTaken = await this.isAskedByPressAsync(request);
    if (!isTaken)
      this.refuseQuietly(Resources.copyPermission);
    return isTaken;
  }

  public async refusePermissionAsync(name: string, request: IWebViewPermissionRequest): Promise<void> {
    if (Resources.quietPermissions.includes(name) || !await this.isAskedByPressAsync(request))
      this.refuseQuietly(name);
    else if (!this.isClosed)
      this.refuse(Resources.permissionRequest);
  }

  public followsExternalLink(request: IWebViewPermissionRequest): boolean {
    const guest = this.guest;
    const address = request.externalURL;
    return !Object.isNull(guest) && request.isMainFrame && !Object.isUndefined(address)
      && this.followsAppLink(guest, address, this.pendingLoad?.press ?? null, () => this.refuseQuietly(Resources.openExternalPermission));
  }

  public async whenPaintedAsync(): Promise<void> {
    await this.guest?.executeJavaScriptInIsolatedWorld(Resources.paintedWorld, [{ code: Resources.fullScreenPaintedScript }]);
  }

  public leaveFullScreen(): void {
    if (!this.isFullScreenValue)
      return;
    this.lastPress = undefined;
    this.isFullScreenAllowed = false;
    const guest = this.guest;
    if (!Object.isNull(guest) && !guest.isDestroyed())
      this.leave(guest);
    this.setFullScreen(false);
  }

  public removeKept(removal: WebViewSessionRemoval | null): void {
    const guest = this.guest;
    const shown = Object.isNull(guest) || guest.isDestroyed() ? null : guest.readHistory();
    if (Object.isNull(removal) || !Object.isNull(this.offeredFile) && removal.covers(this.offeredFile.display)) {
      this.file?.forget();
      this.offeredFile = null;
    }
    const held = [...this.restored, ...Object.isNull(this.file) ? [] : [this.file.url], ...[shown, this.kept].filter(t => !Object.isNull(t)).flatMap(t => t.entries.map(u => u.url))];
    if (Object.isNull(removal)) {
      this.saved = null;
      this.keeper.clear(held, WebViewSessionRemoval.ofAll(held).marks);
      this.formGuard.forget();
      return;
    }
    this.saved = this.saved?.without(removal) ?? null;
    this.keeper.clear(held.filter(t => removal.covers(t)), removal.marks, t => removal.covers(t));
  }

  public clearProfile(): void {
    this.signIns?.end();
    this.removeKept(null);
    this.end(WebViewFailureKind.ProfileCleared);
    this.endAttachWaits(WebViewFailureKind.ProfileCleared);
  }

  public decideSound(): boolean {
    if (this.isStartHidden && !this.isShown && !this.isTypedHere(this.typedAsk))
      this.startAddress = null;
    const startsSound = this.sound.decideStart(Object.isUndefined(this.committedUrl) ? this.startAddress : this.isShown ? this.committedUrl : null);
    this.isStartHidden &&= startsSound;
    return startsSound;
  }

  public followSoundRule(isAffected: (address: string) => boolean): void {
    this.learning?.startAgain(isAffected);
    this.sound.apply();
  }

  public forgetPermissions(): void {
    this.permissions.forgetOnce();
    this.leaveQuestions();
  }

  public close(): void {
    if (this.isClosed)
      return;
    this.setFullScreen(false);
    this.leaveQuestions();
    this.securityKey.end();
    this.isClosed = true;
    this.file?.access.end();
    this.file = null;
    this.offeredFile = null;
    this.boxes.close();
    this.watchLink(false);
    this.siteHold?.resolve();
    this.closePopUp();
    this.keeper.stop();
    this.learning?.stop();
    this.sound.end();
    this.endClose(false);
    this.refusals.close();
    this.quietRefusals.close();
    this.asked.resolve(this.policy);
    this.favicon.close();
    this.end(WebViewFailureKind.ViewClosed);
    this.endAttachWaits(WebViewFailureKind.ViewClosed);
    this.settleFinds(null);
    for (const request of this.waiting.splice(0))
      request.settle(null);
    const guest = this.guest;
    guest?.removeListener(Resources.updateTargetUrlEvent, this.noteTarget);
    this.link.end();
    this.guest = null;
    this.endingPage?.resolve();
    this.forgetDeclined();
    this.pdfViewer.endWaits(false);
    this.endCommits();
    this.loadStop.end(null);
    this.sizeWait.end(null);
    if (!Object.isNull(guest) && !guest.isDestroyed()) {
      if (this.isAttached)
        guest.debugger.detach();
      guest.stop();
    }
    this.isAttached = false;
    this.isReady = false;
    this.focus.reset();
  }

  private relay(guest: IWebViewContents, call: number, method: string, params: JsonObject, ended: AbortSignal, noteSent: () => void,
    finish: (answer: WebViewAnswered) => void): void {
    const isInput = method.startsWith(Resources.inputDomainPrefix);
    const isPageCall = method !== Resources.insertTextMethod && method !== Resources.dispatchKeyEventMethod;
    const presses = this.countPresses(method, params);
    const press = presses > 0 ? Symbol(method) : null;
    const release = Resources.relayedReleaseTypes.has(method) && Resources.relayedReleaseTypes.get(method) === params[Resources.typeField] ? Symbol(method) : null;
    const isUncounted = isInput && !Resources.pressFreeInputMethods.includes(method);
    if (isInput) {
      this.relayedInputs += 1;
      this.learning?.stop();
    }
    if (!Object.isNull(press))
      this.relayedPresses = [...this.relayedPresses, ...Array.from({ length: presses }, () => press)];
    if (!Object.isNull(release))
      this.relayedReleases = [...this.relayedReleases, release];
    if (isInput) {
      this.pressedLink = null;
      this.lastLinkPress = undefined;
      this.noteRelay();
      this.historySwipe.stop();
    }
    if (isInput || Resources.linkMovingMethods.includes(method))
      this.link.noteAgent();
    if (isUncounted)
      this.uncountedInputs += 1;
    if (isPageCall)
      this.startPageCall();
    const sendAsync = (): Promise<unknown> =>
      this.privacyGuard.absorbs(method) ? Promise.resolve({}) : this.sendRelayedAsync(guest, method, params, ended, noteSent);
    const sent = isPageCall ? this.holdFocusAsync(guest).then(sendAsync) : sendAsync();
    if (isInput) {
      const settle = this.untilReleased(() => this.settleInput(guest, press, release, isUncounted));
      void sent.then(settle, settle);
    }
    this.noteModuleCall(guest, method, sent);
    this.noteDomain(method, params, sent);
    const handled = isPageCall ? this.afterPageCallAsync(guest, sent) : sent;
    const delivered = isInput ? handled.finally(() => this.untilDeliveredAsync(t => t.noteSent === noteSent)) : handled;
    const known = isInput && this.pause.asksFirst ? delivered.finally(() => this.untilKeysDeliveredAsync().then(() => this.pause.askAsync(guest))) : delivered;
    known.then(
      reply => finish(OpenWebView.answer(call, reply)),
      (error: unknown) => finish(new WebViewAnswered(call, null,
        new WebViewFailure(WebViewFailureKind.Protocol, Resources.webViewServerErrorCode, error instanceof Error ? error.message : String(error)))));
  }

  private afterPageCallAsync(guest: IWebViewContents, sent: Promise<unknown>): Promise<unknown> {
    const navigated = Promise.withResolvers<void>();
    this.navigationWaits.add(navigated.resolve);
    const pending = (): void => {
      if (this.isBound(guest) && this.isLeaving)
        navigated.resolve();
    };
    void sent.then(pending, pending);
    const rendered = OpenWebView.afterRendererAsync(guest, sent);
    const end = this.untilReleased(() => this.endPageCall());
    const forget = (): void => {
      this.navigationWaits.delete(navigated.resolve);
      end();
    };
    void rendered.then(forget, forget);
    return Promise.race([rendered, navigated.promise.then(() => sent)]);
  }

  private noteDomain(method: string, params: JsonObject, sent: Promise<unknown>): void {
    const dot = method.indexOf(".");
    const domain = method.slice(0, dot);
    const command = method.slice(dot + 1);
    if (command === Resources.disableCommand)
      this.enabledDomains.delete(domain);
    if (command !== Resources.enableCommand)
      return;
    const enabled = new EnabledDomain(method, params, this.enabledDomains.get(domain) ?? null);
    this.enabledDomains.delete(domain);
    this.enabledDomains.set(domain, enabled);
    void sent.then(() => {
      enabled.replaced = null;
    }, () => this.dropEnable(domain, enabled));
  }

  private dropEnable(domain: string, failed: EnabledDomain): void {
    const current = this.enabledDomains.get(domain) ?? null;
    if (current === failed) {
      this.enabledDomains.delete(domain);
      if (!Object.isNull(failed.replaced))
        this.enabledDomains.set(domain, failed.replaced);
      return;
    }
    for (let later = current; !Object.isNull(later); later = later.replaced)
      if (later.replaced === failed)
        later.replaced = failed.replaced;
  }

  private noteModuleCall(guest: IWebViewContents, method: string, sent: Promise<unknown>): void {
    if (method !== Resources.getFrameTreeMethod)
      return;
    void sent.then(reply => {
      if (this.isBound(guest))
        this.mainFrameId = OpenWebView.readFrameTreeId(reply) ?? this.mainFrameId;
    }, () => undefined);
  }

  private endNavigation(): void {
    this.loadingPolicy = null;
    this.isNavigating = false;
    this.isRequested = false;
  }

  private get isLeaving(): boolean {
    return this.isNavigating && this.isRequested;
  }

  private noteLeave(): void {
    if (this.isLeaving)
      this.frameTyping.noteLeave();
  }

  private signalNavigation(): void {
    const waits = this.navigationWaits;
    this.navigationWaits = new Set();
    for (const resolve of waits)
      resolve();
  }

  private listen(guest: IWebViewContents): void {
    WebViewContentsRules.listen(guest, request => {
      if (this.isBound(guest))
        this.refuse(request);
    }, (refusal, isMainFrame) => {
      const certificates = this.certificates;
      if (Object.isNull(certificates) || !this.isBound(guest))
        return false;
      return isMainFrame ? certificates.judgePageAsync(refusal) : certificates.takesRequest(refusal, guest.getURL());
    }, (request, answer) => this.isBound(guest) && this.askSignIn(guest, request, answer));
    guest.takeDialogs((request, answer) => {
      if (!this.isBound(guest))
        return answer(false, String.empty);
      this.boxes.ask(request, guest.readOrigin(), !this.isControlAsked, answer);
    }, () => {
      if (this.isBound(guest))
        this.boxes.end();
    });
    guest.on(Resources.willPreventUnloadEvent, event => {
      if (this.unloadingNetwork === guest || this.replacement.leaves(guest)) {
        event.preventDefault();
        return;
      }
      if (!this.isBound(guest) || this.endClose(false))
        return;
      this.isFormSentAgain = false;
      this.stayBoxes();
    });
    guest.setWindowOpenHandler(details => {
      if (!this.isBound(guest))
        return WindowOpenAnswer.denied;
      if (this.takesPopUp(details))
        return new WindowOpenAnswer(t => this.startPopUp(guest, t));
      this.askForWindow(guest, details);
      return WindowOpenAnswer.denied;
    });
    guest.on(Resources.inputEvent, (_event, input) => {
      if (this.isBound(guest))
        this.hearInput(guest, input);
    });
    guest.on(Resources.beforeMouseEvent, (event, input) => {
      if (!this.isBound(guest))
        return;
      const isAgents = this.mouseReports.isAgents(input);
      if (this.isHeld(input)) {
        event.preventDefault();
        return;
      }
      if (!isAgents)
        this.noteMouseOver();
      this.notePointer(input);
      this.noteLinkInput(input);
      if (Resources.everyFrameMouseTypes.includes(input.type)) {
        this.menu.notePress(input, this.isAskRelayed(input.type), this.platform === Resources.macPlatform);
        this.noteInput(input);
        this.hearHistoryButton(guest, input, isAgents);
      }
    });
    guest.on(Resources.domReadyEvent, () => this.markDocumentReady(guest));
    guest.on(Resources.willFrameNavigateEvent, navigation => this.judgeFrame(guest, navigation));
    guest.on(Resources.didStartNavigationEvent, navigation => this.noteStart(guest, navigation));
    guest.on(Resources.didRedirectNavigationEvent, navigation => {
      if (this.isBound(guest) && navigation.isMainFrame)
        this.sound.noteStart(navigation.url);
    });
    guest.on(Resources.audioStateChangedEvent, () => {
      if (this.isBound(guest))
        this.sound.apply();
    });
    guest.on(Resources.beforeInputEvent, (event, input) => {
      if (this.relayedInputs === 0)
        this.pressOrder.noteKey(input);
      if (this.isBound(guest))
        this.hearKey(guest, event, input);
    });
    guest.on(Resources.blurEvent, () => {
      this.releaseWatchedKeysOf(guest);
      if (this.isBound(guest)) {
        this.cancelShortcut();
        this.dismissal.releaseKey();
      }
    });
    guest.on(Resources.didNavigateEvent, () => {
      if (!this.isBound(guest))
        return;
      this.cancelShortcut();
      this.pdfViewer.endWaits(false);
      this.frameLoads.clear();
      this.isPdf = false;
      this.isPdfHidden = false;
      this.loads.noteDocument();
      this.leaveHistoryPresses();
    });
    guest.on(Resources.didStopLoadingEvent, () => {
      if (this.isBound(guest))
        this.frameLoads.clear();
    });
    for (const name of [Resources.didStartLoadingEvent, Resources.didStopLoadingEvent, Resources.didNavigateEvent, Resources.didNavigateInPageEvent, Resources.pageTitleUpdatedEvent] as const)
      guest.on(name, () => {
        if (this.isBound(guest))
          this.reportState();
      });
    guest.on(Resources.didFrameNavigateEvent, (_event, _url, _code, _status, isMainFrame, processId, routingId) => {
      if (this.isBound(guest))
        this.link.noteDocument(isMainFrame);
      if (!isMainFrame) {
        this.endFrameCommit(guest, processId, routingId);
        this.noteFrameDocument(guest, processId, routingId);
      }
      if (!this.isBound(guest))
        return;
      this.menu.noteNavigation(processId, routingId);
      this.dropHeld();
    });
    guest.on(Resources.didFrameFinishLoadEvent, (_event, _isMainFrame, processId, routingId) => this.endFrameLoad(guest, processId, routingId));
    guest.on(Resources.didFailLoadEvent, (_event, code, description, url, isMainFrame, processId, routingId) => {
      if (!isMainFrame)
        this.endFrameCommit(guest, processId, routingId);
      this.endFrameLoad(guest, processId, routingId);
      if (this.isBound(guest))
        this.menu.noteNavigation(processId, routingId);
      if (this.isBound(guest) && isMainFrame) {
        this.commit.end();
        this.sound.noteRest();
        this.endNavigation();
        this.noteShown(guest, url);
      }
      if (this.isBound(guest) && isMainFrame && code !== Resources.webViewAbortedLoadCode && !OpenWebView.isSourceDocument(url)) {
        this.downloads.noteFailure(url);
        this.local.endLoad();
        const committed = guest.getURL() === url;
        if (committed) {
          this.isFormPage = this.pageLoad?.method === Resources.postMethod;
          this.loads.noteFailure();
          this.siteUse.noteFailure(url);
          this.dismissal.noteNavigation();
          this.reportState();
        }
        this.emit(WebViewEventKind.LoadFailed, {
          [Resources.addressField]: url, [Resources.codeField]: code, [Resources.descriptionField]: description, ...this.certificates?.describeFailure(url, committed)
        });
        if (committed)
          this.favicon.noteFailedNavigation();
      }
    });
    guest.on(Resources.renderProcessGoneEvent, () => {
      if (this.isBound(guest))
        this.crash();
    });
    guest.on(Resources.didNavigateEvent, (_event, url) => {
      if (!this.isBound(guest))
        return;
      this.siteUse.noteDocument(guest, url ?? guest.getURL());
      this.pendingNetworkUnload = null;
      const address = url ?? guest.getURL();
      this.pendingNetworkOrigin = null;
      this.local.noteShown(address);
      if (address !== Resources.blankPage)
        this.networkDocument = this.local.networkOrigin ?? (this.networkDocument === URL.parse(address)?.origin ? this.networkDocument : null);
      this.shownLead = this.pageLead?.isAt(url ?? guest.getURL()) === true ? this.pageLead : null;
      this.dismissal.noteNavigation();
      this.pressedLink = null;
      this.networkLink = null;
      this.boxes.noteDocument();
      this.popUpBoxes?.stay();
      if (Object.isNull(this.popUp))
        this.popUpAddresses.clear();
      this.windowLinks.clear();
      this.documentCount += 1;
      this.pendingLoad = null;
      this.replacement.noteDocument(guest);
      this.endingPage?.resolve();
      this.isFormPage = this.pageLoad?.method === Resources.postMethod;
      this.isFormSentAgain = false;
      this.refusals.forgetHeld();
      this.quietRefusals.forgetHeld();
      this.downloads.noteDocument(guest.getURL());
      this.pictures.forget();
      this.permissions.noteDocument(guest.getURL(), () => guest.readHistory());
      this.forgetLinkPress();
      this.sizeWait.end(guest);
      this.endCommits();
      this.filtering.noteNavigation(guest);
      this.privacyGuard.noteNavigation(guest);
      this.endNavigation();
      this.frameTyping.reset();
      this.noteShown(guest, guest.getURL());
      this.menu.clear();
      this.formGuard.noteDocument(guest.getURL());
      this.noteCommitted(guest, true);
      this.signIns?.noteDocument();
      this.watchLinks(guest);
      this.endFind();
      this.takeSiteZoom(url ?? guest.getURL());
      this.restoreZoom();
      this.favicon.noteNavigation();
    });
    guest.on(Resources.didStopLoadingEvent, () => this.noteLoadEnd(guest));
    guest.on(Resources.consoleMessageEvent, event => {
      if (this.isBound(guest) && event.message === Resources.printRefusedText)
        this.refuse(Resources.printRequest, WebViewFrameValues.readOne(() => event.frame?.origin));
    });
    guest.on(Resources.pageFaviconUpdatedEvent, (_event, favicons) => {
      if (this.isBound(guest))
        void this.favicon.updateAsync(guest, favicons);
    });
    guest.on(Resources.didNavigateInPageEvent, (_event, url, isMainFrame, processId, routingId) => {
      if (!this.isBound(guest))
        return;
      this.inPageCount += 1;
      if (isMainFrame)
        this.networkLink = null;
      if (isMainFrame && url === this.pressedLink)
        this.pressedLink = null;
      this.menu.noteNavigation(processId, routingId);
      this.formGuard.noteAddress(guest.getURL());
      this.noteCommitted(guest, false);
      this.focus.noteStop(guest);
      if (isMainFrame) {
        if (this.boxes.endsAt(url))
          this.stayBoxes();
        this.focus.noteMove(guest);
      }
    });
    guest.on(Resources.foundInPageEvent, (_event, result) => {
      if (this.isBound(guest))
        this.noteFound(result);
    });
    guest.on(Resources.contextMenuEvent, (_event, params) => {
      if (this.isBound(guest))
        this.showMenu(params);
    });
    guest.on(Resources.enterHtmlFullScreenEvent, () => {
      if (!this.isBound(guest))
        return;
      void this.followEntryAsync(guest);
      this.enterFullScreen(guest);
    });
    guest.on(Resources.leaveHtmlFullScreenEvent, () => {
      if (!this.isBound(guest))
        return;
      this.entering = null;
      this.fullScreenAskers.clear();
      this.setFullScreen(false);
    });
    guest.on(Resources.zoomChangedEvent, (_event, direction) => {
      if (this.isBound(guest))
        this.stepZoomByInput(direction === Resources.zoomInDirection ? 1 : -1);
    });
    this.releases = new Set();
    guest.on(Resources.destroyedEvent, () => this.unbind(guest));
    guest.debugger.on(Resources.messageEvent, (_event, method, params, sessionId) => {
      if (this.isBound(guest))
        this.receive(guest, method, params, sessionId);
    });
    guest.debugger.on(Resources.detachEvent, () => {
      if (this.isBound(guest))
        this.detach(guest);
    });
  }

  private showMenu(params: IWebViewMenuParams): void {
    if (this.menu.isForPerson)
      this.emit(WebViewEventKind.ContextMenu, { [Resources.menuField]: this.menu.show(params).toJson() });
  }

  private isBound(guest: IWebViewContents): boolean {
    return this.guest === guest;
  }

  private takesCalls(guest: IWebViewContents): boolean {
    return this.isReady && guest.debugger.isAttached();
  }

  private unbind(guest: IWebViewContents): void {
    if (!this.isBound(guest))
      return;
    this.replacing = null;
    this.endingPage?.resolve();
    this.closePopUp();
    this.boxes.end();
    this.link.end();
    this.leaveQuestions();
    this.securityKey.end();
    this.releaseWatchedKeys();
    this.entering = null;
    this.setFullScreen(false);
    this.favicon.close();
    this.filtering.endRequests();
    this.guest = null;
    this.pdfViewer.endWaits(false);
    this.sending.clear();
    guest.removeListener(Resources.updateTargetUrlEvent, this.noteTarget);
    this.siteUse.forgetDocument();
    this.refusals.forgetHeld();
    this.quietRefusals.forgetHeld();
    this.endCommits();
    this.refocusGuest = null;
    this.loadStop.end(guest);
    this.sizeWait.end(guest);
    this.isAttached = false;
    this.isReady = false;
    this.focus.reset();
    this.endFind();
    this.end(WebViewFailureKind.Unavailable);
    this.releaseCalls();
    this.endClose(true);
  }

  private enterFullScreen(guest: IWebViewContents): void {
    const isAllowed = this.isFullScreenAllowed;
    this.isFullScreenAllowed = false;
    if (isAllowed)
      this.setFullScreen(true);
    else if (!this.isFullScreenValue)
      this.leave(guest);
  }

  private async followEntryAsync(guest: IWebViewContents): Promise<void> {
    const entry = Symbol();
    this.entering = entry;
    this.isLeaveDue = false;
    const abort = new AbortController();
    const late = this.waitAsync(Resources.fullScreenEntryTimeout, abort.signal).catch(() => undefined);
    await Promise.race([late, this.askEntryAsync(guest).then(t => t === true ? undefined : late, () => late)]);
    abort.abort();
    if (this.entering !== entry)
      return;
    this.entering = null;
    if (this.isLeaveDue && !guest.isDestroyed())
      OpenWebView.sendEscape(guest);
  }

  private async askEntryAsync(guest: IWebViewContents): Promise<unknown> {
    const [asker, another] = this.fullScreenAskers;
    this.fullScreenAskers.clear();
    if (Object.isUndefined(asker) || !Object.isUndefined(another))
      return false;
    return await (Object.isNull(asker)
      ? guest.executeJavaScriptInIsolatedWorld(Resources.fullScreenWorld, [{ code: Resources.fullScreenEntryScript }])
      : guest.executeJavaScriptInFrame(asker, Resources.fullScreenEntryScript));
  }

  private leave(guest: IWebViewContents): void {
    if (Object.isNull(this.entering))
      OpenWebView.sendEscape(guest);
    else
      this.isLeaveDue = true;
  }

  private setFullScreen(isFullScreen: boolean): void {
    if (this.isFullScreenValue === isFullScreen)
      return;
    this.isFullScreenValue = isFullScreen;
    this.isAtTopEdge = false;
    const origin = OpenWebView.originOf(this.committedUrl ?? String.empty);
    this.emit(WebViewEventKind.FullScreen, {
      [Resources.isFullScreenField]: isFullScreen,
      [Resources.originField]: origin === Resources.nullOrigin ? null : origin
    });
  }

  private untilReleased(release: () => void): () => void {
    const releases = this.releases;
    const run = (): void => {
      if (releases.delete(run))
        release();
    };
    releases.add(run);
    return run;
  }

  private releaseCalls(): void {
    for (const release of [...this.releases])
      release();
  }

  private noteCommitted(guest: IWebViewContents, isNewDocument: boolean): void {
    this.kept = null;
    const url = guest.getURL();
    if (url.length > 0 && url !== Resources.blankPage)
      this.commitAddress(url);
    if (this.restoring !== guest)
      this.keeper.noteVisit(url, isNewDocument);
    this.noteSessionChange();
  }

  private commitAddress(url: string): void {
    this.committedUrl = url;
    this.committedLoad = this.loads.shown;
  }

  private noteSessionChange(): void {
    this.keeper.noteChange(() => this.readSessionAsync());
  }

  private async readSessionAsync(): Promise<WebViewSavedSession | null> {
    return (await this.readPageStateAsync())?.session ?? null;
  }

  private async readPageStateAsync(): Promise<IWebViewSessionRead | null> {
    const guest = this.guest;
    if (Object.isNull(guest) || guest.isDestroyed())
      return null;
    const scroll = this.findPendingScroll(guest) ?? await this.readScrollAsync(guest);
    try {
      const history = this.guest === guest ? this.readCommittedHistory() : null;
      if (Object.isNull(history))
        return null;
      const mark = this.markHistory(history);
      const judged = await this.formGuard.judgeAsync(guest, history);
      if (Object.isNull(judged))
        this.noteSessionChange();
      return Object.isNull(judged) ? null
        : { session: new WebViewSavedSession(judged, scroll), mark, holdsPage: judged.entries[judged.index]?.pageState === history.entries[history.index]?.pageState };
    }
    catch (error) {
      this.log(Resources.formatWebViewSessionNotRead(this.info.module, this.info.id, String(error)));
      return null;
    }
  }

  private readLastHistory(): WebViewHistory | null {
    try {
      const history = this.readCommittedHistory();
      return Object.isNull(history) ? null : this.formGuard.keepJudged(history);
    }
    catch (error) {
      this.log(Resources.formatWebViewSessionNotRead(this.info.module, this.info.id, String(error)));
      return null;
    }
  }

  private readCommittedHistory(savesFile: boolean = true): WebViewHistory | null {
    const guest = this.guest;
    if (Object.isNull(guest) || guest.isDestroyed() || guest.getURL() !== this.committedUrl)
      return null;
    const history = this.led.mark(guest.readHistory());
    const file = this.file;
    if (Object.isNull(file) || Object.isNull(history))
      return history;
    const binding = this.keeper.fileBinding;
    const savedPage = !savesFile || Object.isNull(binding) ? null : this.offeredFile?.save(binding);
    const entries = history.entries.map(t => !this.knowsFile(t.url) ? t : {
      url: this.shownAddress(t.url), title: file.shownTitle(t.title), ...Object.isNullOrUndefined(savedPage) ? {} : { savedPage }
    });
    return new WebViewHistory(entries, history.index);
  }

  private findPendingScroll(guest: IWebViewContents): ScrollPosition | null {
    const pending = this.pendingScroll;
    return !Object.isNull(pending) && pending.guest === guest && pending.url === guest.getURL() && pending.count === this.navigationCount && pending.inputs === this.inputCount
      ? pending.scroll : null;
  }

  private async attachAsync(guest: IWebViewContents): Promise<string | null> {
    try {
      WebViewContentsRules.attach(guest);
      this.isAttached = true;
      this.formGuard.start(guest);
      await Promise.all([WebViewSmallVideo.hearAsync(guest),
        WebViewContentsRules.startAsync(guest, this.printGuard, this.privacyGuard, t => this.log(Resources.formatWebViewTakesDrops(this.info.id, t)))]);
      if (this.isBound(guest) && this.loads.hear())
        void this.findShownAsync(guest);
      if (this.platform !== Resources.macPlatform) {
        await guest.debugger.sendCommand(Resources.addScriptMethod,
          { [Resources.sourceField]: Resources.accessKeyScript, [Resources.worldNameField]: Resources.accessKeyWorld, [Resources.runImmediatelyField]: true });
      }
      this.magnify.begin(guest);
      if (!Object.isNull(this.historyScript))
        await WebViewHistoryPress.hearAsync(guest, this.historyScript);
      for (const enabled of [...this.enabledDomains.values()])
        await guest.debugger.sendCommand(enabled.method, enabled.params);
      this.pause.join(guest);
      if (this.isBound(guest) && this.isAttached && guest.debugger.isAttached()) {
        this.isReady = true;
        this.takeDrops();
        for (const go of [...this.attachWaits.keys()])
          go(guest);
      }
      return null;
    }
    catch (error) {
      return String(error);
    }
  }

  private async findShownAsync(guest: IWebViewContents): Promise<void> {
    const reply = await guest.debugger.sendCommand(Resources.getFrameTreeMethod, {}).catch(() => null);
    const frame = OpenWebView.readObject(OpenWebView.readObject(OpenWebView.readObject(reply)?.[Resources.frameTreeField])?.[Resources.frameField]);
    const loader = frame?.[Resources.loaderIdField];
    if (!this.isBound(guest) || !this.loads.noteFound(Object.isString(loader) ? loader : null))
      return;
    if (this.committedUrl === guest.getURL())
      this.commitAddress(guest.getURL());
    this.mainFrameId ??= OpenWebView.readId(frame);
    this.reportState();
  }

  private endLookup(): void {
    this.lookupCount -= 1;
    if (this.lookupCount === 0)
      for (const settle of this.lookupsSettled.splice(0))
        settle();
  }

  private lookupsAsync(): Promise<void> {
    return new Promise(resolve => this.lookupsSettled.push(resolve));
  }

  private end(kind: WebViewFailureKind): void {
    for (const end of [...this.endings])
      end(kind);
  }

  private dropInput(): void {
    this.touchPoints = [];
    for (const end of [...this.inputEndings])
      end(WebViewFailureKind.PagePaused);
    this.dropRelayedKeys();
  }

  private dropRelayedKeys(): void {
    this.heldInputs = this.heldInputs.filter(t => t.kind !== HeldInputKind.Relayed);
    this.undeliveredInputs = this.undeliveredInputs.filter(t => t.kind !== HeldInputKind.Relayed);
    this.noteKeysDelivered();
  }

  private resetPause(): void {
    this.dropRelayedKeys();
    this.pause.reset();
  }

  private untilKeysDeliveredAsync(): Promise<void> {
    return this.untilDeliveredAsync(t => t.kind === HeldInputKind.Relayed);
  }

  private async untilDeliveredAsync(isAwaited: (held: WebViewHeldInput) => boolean): Promise<void> {
    while ([...this.heldInputs, ...this.undeliveredInputs].some(isAwaited))
      await new Promise<void>(resolve => this.keyDeliveries.add(resolve));
  }

  private noteKeysDelivered(): void {
    for (const resolve of this.keyDeliveries)
      resolve();
    this.keyDeliveries.clear();
  }

  private endAttachWaits(kind: WebViewFailureKind): void {
    for (const end of [...this.attachWaits.values()])
      end(kind);
  }

  private endFind(): void {
    const guest = this.guest;
    if (!Object.isUndefined(this.search) && !Object.isNull(guest) && !guest.isDestroyed())
      guest.stopFindInPage(Resources.clearSelection);
    this.search = undefined;
    this.settleFinds(OpenWebView.ended());
  }

  private takeSiteZoom(url: string): void {
    const host = !Object.isNull(this.file) && this.knowsFile(url) ? this.file.url : URL.parse(url)?.hostname ?? String.empty;
    const isOther = host !== this.zoomedHost;
    this.zoomedHost = host;
    const factor = this.zooms.zoomOf(host);
    if (Object.isNull(this.zooms.hosts) || !isOther || factor === this.zoomFactor)
      return;
    this.zoomFactor = factor;
    this.emit(WebViewEventKind.Zoom, { [Resources.factorField]: factor, [Resources.bySiteField]: true });
  }

  private restoreZoom(): void {
    const guest = this.guest;
    if (!Object.isNull(guest) && guest.getZoomFactor() !== this.zoomFactor)
      guest.setZoomFactor(this.zoomFactor);
  }

  private requestFindAsync(guest: IWebViewContents, search: { readonly text: string; readonly matchCase: boolean }, isNew: boolean, forward: boolean): Promise<JsonObject | null> {
    const id = guest.findInPage(search.text, { forward, findNext: isNew, matchCase: search.matchCase });
    this.lastFind = id;
    const abort = new AbortController();
    this.waitAsync(Resources.webViewFindTimeout, abort.signal).then(() => this.settleFind(id, OpenWebView.timedOut()), () => undefined);
    return new Promise(resolve => this.finds.set(id, found => {
      abort.abort();
      resolve(found);
    }));
  }

  private settleFind(id: number, found: JsonObject): void {
    const resolve = this.finds.get(id);
    if (Object.isUndefined(resolve))
      return;
    this.finds.delete(id);
    resolve(found);
  }

  private noteFound(result: { readonly requestId: number; readonly activeMatchOrdinal: number; readonly matches: number; readonly finalUpdate: boolean }): void {
    if (!result.finalUpdate || Object.isUndefined(this.search))
      return;
    const found = OpenWebView.found(result.matches, result.activeMatchOrdinal);
    this.settleFinds(found, result.requestId);
    if (result.requestId === this.lastFind)
      this.emit(WebViewEventKind.Found, found);
  }

  private settleFinds(found: JsonObject | null, upTo: number = Number.MAX_SAFE_INTEGER): void {
    for (const [id, resolve] of [...this.finds]) {
      if (id > upTo)
        continue;
      this.finds.delete(id);
      resolve(found);
    }
  }

  private judgeZoomKey(event: IPreventableEvent, stroke: IKeyStroke): void {
    const isMac = this.platform === Resources.macPlatform;
    const step = Resources.webViewZoomKeys.get(stroke.code) ?? Resources.webViewZoomKeys.get(stroke.key);
    if (Object.isUndefined(step) || stroke.altKey || stroke.ctrlKey === isMac || stroke.metaKey !== isMac)
      return;
    event.preventDefault();
    if (step === 0) {
      this.changeZoom(this.zooms.usual);
      this.magnify.reset(this.guest);
    }
    else
      this.stepZoomByInput(step);
  }

  private goToAsync(url: string | undefined, policy: WebViewNavigationPolicy): Promise<JsonObject | null> {
    return Object.isUndefined(url) ? Promise.resolve(null) : this.loadAskedAsync(url, false, this.ledAgain(url, policy), this.loadedAsk, false, null, new WebViewLoadAgain(this.committedLoad));
  }

  private static latestAddress(requests: readonly WebViewNavigationRequest[]): WebViewNavigationRequest | undefined {
    return requests.filter(t => !t.isOpening && t.isWaiting).sort((a, b) => a.ask - b.ask).at(-1);
  }

  private async findAllowedAsync(requests: readonly WebViewNavigationRequest[]): Promise<WebViewNavigationRequest | undefined> {
    let request = OpenWebView.latestAddress(requests);
    while (!Object.isUndefined(request)) {
      this.pendingCount += 1;
      const reach = await this.reachOpeningAsync(request.url, request.policy, !Object.isNull(request.windowLink));
      this.pendingCount -= 1;
      if (request.ask < this.loadedAsk)
        request.settle(OpenWebView.started());
      else if (reach === WebViewReach.Reached || reach instanceof WebViewLocalGrant)
        break;
      else
        request.refuse(this.answerRefusal(request.url, request.policy, reach));
      request = OpenWebView.latestAddress(requests);
    }
    return request;
  }

  private async goToLatestAsync(first: WebViewNavigationRequest | undefined, requests: readonly WebViewNavigationRequest[]): Promise<JsonObject | null> {
    let answer = await this.goToRequestAsync(first, requests);
    let address = first;
    while (!Object.isUndefined(address) && !Object.isNull(answer) && address.ask > this.loadedAsk) {
      address.refuse(answer);
      address = await this.findAllowedAsync(requests);
      answer = await this.goToRequestAsync(address, requests);
    }
    return answer;
  }

  private settleWaiting(requests: readonly WebViewNavigationRequest[], answer: JsonObject | null): void {
    for (const request of requests) {
      request.settleRefusal(request.ask < this.loadedAsk ? OpenWebView.started() : null);
      request.settle(request.owns(answer) ? answer : OpenWebView.withoutLoad(answer));
    }
  }

  private async goToRequestAsync(address: WebViewNavigationRequest | undefined, requests: readonly WebViewNavigationRequest[]): Promise<JsonObject | null> {
    const target = address ?? requests.find(t => t.isOpening);
    if (Object.isUndefined(target))
      return null;
    const answer = await this.loadAskedAsync(target.url, target.isOpening, target.policy, target.ask, target.countsAsPress, target.controls, target.again, target.windowLink);
    target.noteOwn(answer);
    return answer;
  }

  private async goToNewerAsync(requests: readonly WebViewNavigationRequest[]): Promise<JsonObject> {
    const newer = requests.filter(t => t.ask > this.loadedAsk);
    return await this.goToLatestAsync(await this.findAllowedAsync(newer), newer) ?? OpenWebView.started();
  }

  private async holdSiteAsync(): Promise<void> {
    if (this.isClosed)
      return;
    this.siteHold ??= Promise.withResolvers();
    this.input(Resources.inputSitesHeldKind, { [Resources.offersDebianPackageField]: this.sites.offersDebianPackage });
    await this.siteHold.promise;
  }

  private leaveSite(): void {
    if (Object.isNull(this.siteHold))
      return;
    this.siteHold.resolve();
    this.siteHold = null;
    this.input(Resources.inputSitesLeftKind);
  }

  private async startSavedAsync(guest: IWebViewContents, count: number): Promise<void> {
    if (!this.sites.isOpen && !this.waiting.some(t => !t.isOpening && t.url === Resources.blankPage))
      await this.holdSiteAsync();
    const plain = (await this.asked.promise).openingLocal(false);
    const url = Object.isNull(this.saved) ? null : this.saved.history.currentUrl;
    let address: WebViewNavigationRequest | undefined;
    let allowed: string | null;
    let network: WebViewLocalGrant | null;
    let policy: WebViewNavigationPolicy;
    for (;;) {
      do {
        address = await this.findAllowedAsync(this.waiting);
        policy = this.waiting.find(t => t.isOpening && this.matchesOpening(t.url, url))?.policy ?? plain;
        const closed = Object.isNull(this.offeredFile) && !Object.isNull(url) && Resources.savedPageDisplayPattern.test(url);
        const candidate = Object.isUndefined(address) ? url : null;
        const reach = Object.isNull(candidate) || closed ? WebViewReach.Refused : await this.reachOpeningAsync(candidate, policy);
        network = reach instanceof WebViewLocalGrant ? reach : null;
        allowed = !Object.isNull(candidate) && (closed || (reach === WebViewReach.Reached || !Object.isNull(network))
          && (this.acceptsFile(candidate, policy) || this.permits(candidate, policy))) ? candidate : null;
      } while (OpenWebView.latestAddress(this.waiting) !== address);
      if (this.guest !== guest || this.isClosed || !this.isSavedPending)
        return;
      if (Object.isUndefined(address))
        break;
      if (!await this.passesOverAsync(guest, count, address))
        return;
    }
    const saved = this.saved;
    this.isSavedPending = false;
    const waiting = this.waiting.splice(0);
    let answer: JsonObject | null;
    if (!Object.isNull(allowed) && !Object.isNull(saved)) {
      this.saved = null;
      const [history, current] = this.prepareFileHistory(guest, saved.history, allowed);
      this.committedUrl = current;
      this.committedLoad = this.loads.take();
      this.restored = history.entries.map(t => t.url);
      this.isStarted = true;
      answer = this.beginRestore(guest, history, current, saved.scroll, policy, this.committedLoad, network);
      waiting.find(t => t.isOpening)?.noteOwn(answer);
    }
    else {
      if (!Object.isNull(saved) && !this.isSavedRefused)
        this.log(Resources.formatWebViewSessionRefused(this.info.module, this.info.id));
      answer = await this.goToRequestAsync(undefined, waiting);
      if (this.navigationCount === count && this.isBound(guest) && !guest.isDestroyed())
        this.stayUnopened(guest, count);
    }
    this.settleWaiting(waiting, answer);
  }

  private async passesOverAsync(guest: IWebViewContents, count: number, address: WebViewNavigationRequest): Promise<boolean> {
    this.isSavedPending = false;
    const waiting = this.waiting.splice(0);
    this.passed = { guest, waiting };
    address.settle(await this.goToRequestAsync(address, waiting));
    if (this.navigationCount === count && this.lookupCount > 0)
      await this.lookupsAsync();
    this.passed = null;
    if (this.navigationCount === count && this.isBound(guest) && !guest.isDestroyed()) {
      this.isSavedPending = true;
      this.waiting.unshift(...waiting);
      return true;
    }
    this.settleWaiting(waiting, this.isClosed ? null : await this.goToNewerAsync(waiting));
    return false;
  }

  private prepareFileHistory(guest: IWebViewContents, history: WebViewHistory, url: string): readonly [WebViewHistory, string] {
    const location = this.offeredFile;
    const display = history.entries.find(t => Resources.savedPageDisplayPattern.test(t.url))?.url;
    if (Object.isUndefined(display))
      return [history, url];
    const base = SavedPageLocation.pageOf(display);
    const page = this.startFile(guest, location?.display === base ? location : base);
    let current = url;
    const entries = history.entries.map((entry, index) => {
      if (SavedPageLocation.pageOf(entry.url) !== base) {
        if (!entry.url.startsWith(Resources.fileProtocol))
          return entry;
        if (index === history.index)
          current = Resources.blankPage;
        return { url: Resources.blankPage, title: String.empty };
      }
      const address = index === history.index ? page.access.address : page.access.newHistoryAddress();
      this.fileAddresses.add(address);
      const target = address + SavedPageLocation.fragmentOf(entry.url);
      if (index === history.index)
        current = target;
      return { url: target, title: page.shownTitle(entry.title) };
    });
    return [new WebViewHistory(entries, history.index), current];
  }

  private stayUnopened(guest: IWebViewContents, count: number): void {
    if (Object.isNull(this.saved)) {
      void guest.loadURL(Resources.blankPage).catch(() => undefined);
      return;
    }
    this.isSavedPending = true;
    this.isSavedRefused = true;
    this.asked = Promise.withResolvers();
    void this.startSavedAsync(guest, count);
  }

  private async startPristineAsync(guest: IWebViewContents, count: number, policy: WebViewNavigationPolicy): Promise<void> {
    await this.printGuard.settleAsync(guest);
    if (this.guest === guest)
      await this.startAsync(guest, true, count, policy);
  }

  private async startAsync(guest: IWebViewContents, isPristine: boolean, count: number, policy: WebViewNavigationPolicy): Promise<void> {
    if (isPristine && this.isSavedPending) {
      const started = this.startSavedAsync(guest, count);
      return this.isSavedRefused ? undefined : started;
    }
    this.isSavedPending = false;
    const waiting = this.waiting.splice(0);
    const kept = isPristine && waiting.length === 0 ? this.kept : null;
    const scroll = this.keptScroll;
    this.restored = Object.isNull(kept) ? [] : kept.entries.map(t => t.url);
    this.kept = null;
    this.keptScroll = null;
    if (this.lookupCount > 0)
      await this.lookupsAsync();
    const answer = this.navigationCount !== count ? await this.goToNewerAsync(waiting)
      : waiting.length > 0 ? await this.goToLatestAsync(await this.findAllowedAsync(waiting), waiting)
        : Object.isNull(kept) ? await this.goToAsync(this.committedUrl, policy) : await this.restoreAsync(guest, kept, scroll, policy);
    this.settleWaiting(waiting, answer);
  }

  private async restoreAsync(guest: IWebViewContents, kept: WebViewHistory, scroll: ScrollPosition | null, policy: WebViewNavigationPolicy): Promise<JsonObject | null> {
    const count = this.navigationCount;
    const url = kept.currentUrl;
    const wasFile = !Object.isUndefined(this.committedUrl) && this.knowsFile(this.committedUrl) && url === this.shownAddress(this.committedUrl);
    const isRestorable = !Object.isNull(url) && (wasFile
      ? Object.isNull(this.offeredFile) || this.acceptsFile(url, policy.openingLocal(true, false))
      : url === this.committedUrl && await this.reachAsync(url, policy) === WebViewReach.Reached && this.permits(url, policy))
      && !this.isClosed && this.guest === guest;
    if (this.navigationCount !== count)
      return null;
    if (!isRestorable)
      return this.goToAsync(this.committedUrl, policy);
    const [history, current] = this.prepareFileHistory(guest, kept, url);
    this.committedUrl = current;
    this.restored = history.entries.map(t => t.url);
    return this.beginRestore(guest, history, current, scroll, policy, this.committedLoad);
  }

  private beginRestore(guest: IWebViewContents, kept: WebViewHistory, url: string, scroll: ScrollPosition | null, policy: WebViewNavigationPolicy,
    load: number | null | undefined, network: WebViewLocalGrant | null = null): JsonObject {
    const count = this.navigationCount;
    const inputs = this.inputCount;
    this.isCrashed = false;
    this.pendingScroll = Object.isNull(scroll) ? null : { guest, scroll, url: kept.currentUrl, count, inputs };
    this.loadingPolicy = policy;
    this.expectLocal(url, this.ledAgain(url, policy), network);
    this.restoring = guest;
    let restoring: Promise<void> = Promise.resolve();
    this.loads.run(load, () => {
      restoring = guest.restoreHistoryAsync(kept);
    });
    const restored = restoring.finally(() => {
      if (this.restoring === guest)
        this.restoring = null;
    });
    this.historyRestored = restored.then(() => undefined, () => undefined);
    void restored.then(() => this.scrollBackAsync(guest, kept, count, inputs, scroll), (error: unknown) => {
      if (this.navigationCount !== count || this.guest !== guest || this.isClosed)
        return Promise.resolve();
      if (guest.getURL() === String.empty) {
        this.log(Resources.formatWebViewSessionNotRestored(this.info.module, this.info.id, String(error)));
        void this.goToAsync(this.committedUrl, policy);
        return Promise.resolve();
      }
      if (Object.isNull(scroll) || guest.isDestroyed() || guest.getURL() !== kept.currentUrl)
        return Promise.resolve();
      this.log(Resources.formatWebViewRestoreFailedShown(this.info.module, this.info.id, String(error)));
      return this.waitForLoadStopAsync(guest).then(() => this.scrollBackAsync(guest, kept, count, inputs, scroll));
    }).finally(() => {
      if (this.pendingScroll?.guest === guest)
        this.pendingScroll = null;
    });
    return OpenWebView.started(load);
  }

  private waitForLoadStopAsync(guest: IWebViewContents): Promise<void> {
    if (!guest.isLoading())
      return Promise.resolve();
    return this.loadStop.startAsync(guest);
  }

  private async scrollBackAsync(guest: IWebViewContents, kept: WebViewHistory, count: number, inputs: number, scroll: ScrollPosition | null): Promise<void> {
    if (Object.isNull(scroll) || scroll.isTop)
      return;
    const documents = this.documentCount;
    const shown = await this.readSizedScrollAsync(guest);
    if (!Object.isNull(scroll.anchor) && Object.isNull(this.findScrollBackStop(guest, kept, count, documents, inputs, shown)) && await this.showAnchorAsync(guest, scroll.anchor))
      return;
    if (!Object.isNull(shown) && shown.equals(scroll))
      return;
    const stop = this.findScrollBackStop(guest, kept, count, documents, inputs, shown) ?? OpenWebView.findShownStop(shown);
    if (!Object.isNull(stop)) {
      this.log(Resources.formatWebViewScrollNotRestored(this.info.module, this.info.id, scroll.x, scroll.y, stop));
      return;
    }
    await guest.executeJavaScriptInIsolatedWorld(Resources.scrollBackWorld, [{ code: Resources.formatScrollBackScript(scroll.x, scroll.y) }]).catch((error: unknown) =>
      this.log(Resources.formatWebViewScrollNotRestored(this.info.module, this.info.id, scroll.x, scroll.y, Resources.formatWebViewScrollScriptFailed(String(error)))));
  }

  private findScrollBackStop(guest: IWebViewContents, kept: WebViewHistory, count: number, documents: number, inputs: number, shown: ScrollPosition | null): string | null {
    if (this.guest !== guest)
      return Resources.webViewScrollUnbound;
    if (this.navigationCount !== count || this.documentCount !== documents)
      return Resources.webViewScrollNavigated;
    if (Object.isNull(shown))
      return Resources.webViewScrollUnread;
    if (guest.getURL() !== kept.currentUrl)
      return Resources.webViewScrollRedirected;
    return this.inputCount === inputs ? null : Resources.webViewScrollInput;
  }

  private showAnchorAsync(guest: IWebViewContents, anchor: WebViewScrollAnchor): Promise<boolean> {
    return guest.executeJavaScriptInIsolatedWorld(Resources.scrollBackWorld, [{ code: Resources.formatAnchorBackScript(JSON.stringify(anchor.toJson())) }]).then(t => t === true, () => false);
  }

  private async readScrollAsync(guest: IWebViewContents): Promise<ScrollPosition | null> {
    const abort = new AbortController();
    const read = this.readLayoutScrollAsync(guest);
    const late = this.waitAsync(Resources.webViewScrollReadTimeout, abort.signal).then(() => null, () => null);
    const scroll = await Promise.race([read, late]);
    const anchor = Object.isNull(scroll) || scroll.isTop ? null : await Promise.race([this.readAnchorAsync(guest), late]);
    abort.abort();
    return Object.isNull(scroll) || Object.isNull(anchor) ? scroll : new ScrollPosition(scroll.x, scroll.y, anchor);
  }

  private async readAnchorAsync(guest: IWebViewContents): Promise<WebViewScrollAnchor | null> {
    try {
      return guest.isLoading() ? null
        : WebViewScrollAnchor.read(JsonReader.fromValue(await guest.executeJavaScriptInIsolatedWorld(Resources.scrollBackWorld, [{ code: Resources.anchorFindScript }])));
    }
    catch {
      return null;
    }
  }

  private async readSizedScrollAsync(guest: IWebViewContents): Promise<ScrollPosition | null> {
    const viewport = await this.readLayoutViewportAsync(guest);
    if (viewport?.[Resources.clientWidthField] !== 0 && viewport?.[Resources.clientHeightField] !== 0)
      return OpenWebView.readScroll(viewport);
    const ended = this.sizeWait.startAsync(guest).then(() => false);
    const sized = guest.executeJavaScriptInIsolatedWorld(Resources.scrollBackWorld, [{ code: Resources.sizeWaitScript }]).then(() => true, () => false);
    const isSized = await Promise.race([sized, ended]);
    this.sizeWait.end(guest);
    return isSized ? this.readLayoutScrollAsync(guest) : null;
  }

  private readLayoutScrollAsync(guest: IWebViewContents): Promise<ScrollPosition | null> {
    return this.readLayoutViewportAsync(guest).then(t => OpenWebView.readScroll(t));
  }

  private readLayoutViewportAsync(guest: IWebViewContents): Promise<JsonObject | null> {
    return guest.debugger.sendCommand(Resources.layoutMetricsMethod, {}).then(t => OpenWebView.readObject(OpenWebView.readObject(t)?.[Resources.layoutViewportField]), () => null);
  }

  private static findShownStop(shown: ScrollPosition | null): string | null {
    return Object.isNull(shown) || shown.isTop ? null : Resources.formatWebViewScrollShown(shown.x, shown.y);
  }

  private static readScroll(viewport: JsonObject | null): ScrollPosition | null {
    const [x, y] = [viewport?.[Resources.pageXField], viewport?.[Resources.pageYField]];
    return Number.isSafeInteger(x) && Number.isSafeInteger(y) ? new ScrollPosition(Number(x), Number(y)) : null;
  }

  private async actOnNewPageAsync(ask: WebViewAskedAction): Promise<JsonObject | null> {
    const guest = this.guest;
    this.pendingCount += 1;
    await this.pageReady;
    this.pendingCount -= 1;
    if (ask.isOvertaken())
      return OpenWebView.started();
    return this.guest === guest ? this.actUnlessOvertakenAsync(ask) : this.actOnNewPageAsync(ask);
  }

  private async reopenFileAsync(guest: IWebViewContents, ask: WebViewAskedAction, previous: SavedPageFile, address: string, move: (() => void) | null,
    offset: number = 0): Promise<JsonObject | null> {
    const { policy } = ask;
    const offered = this.offeredFile;
    const url = previous.url;
    const count = this.navigationCount;
    const links = this.followedLinks;
    this.pendingCount += 1;
    const leaving = previous.isClosed || !Object.isNull(offered) && this.acceptsFile(url, policy)
      ? this.leavesAsync(guest, previous.isClosed ? Resources.blankPage : url, policy, true, address) : null;
    const leaves = this.leaveCount;
    const allowed = !Object.isNull(leaving) && await leaving;
    this.pendingCount -= 1;
    const isOvertaken = ask.isOvertaken() || this.navigationCount !== count;
    const waits = !Object.isNull(move) && this.waitsForPage(guest, ask);
    const isRefused = !allowed || policy.permission !== this.policy.permission || this.offeredFile !== offered || this.file !== previous;
    if (allowed && (isOvertaken || waits || isRefused)
      && this.isBound(guest) && this.navigationCount === count && this.leaveCount === leaves && this.followedLinks === links)
      this.stayOn(guest);
    if (isOvertaken)
      return OpenWebView.started();
    if (!this.isBound(guest) || guest.isDestroyed())
      return null;
    if (waits && !Object.isNull(move))
      return this.moveAsync(guest, ask, offset, move);
    if (isRefused)
      return this.answerRefusal(url, policy, WebViewReach.Refused);
    if (!Object.isNull(move) && guest.readHistoryEntry(offset) !== address)
      return this.actUnlessOvertakenAsync(ask);
    this.navigationCount += 1;
    this.isCrashed = false;
    this.boxes.noteHistoryMove();
    const load = this.startLoad(guest, true, () => {
      this.loadingPolicy = policy;
      if (!Object.isNull(move) && previous.access.active && SavedPageLocation.pageOf(address) === previous.access.address
        && SavedPageLocation.pageOf(guest.getURL()) === previous.access.address) {
        move();
        return;
      }
      const page = this.startFile(guest, previous.isClosed || Object.isNull(this.offeredFile) ? url : this.offeredFile);
      page.access.expectHistory(address);
      if (Object.isNull(move))
        guest.reload();
      else
        move();
    }, this.loads.take(), false);
    return OpenWebView.started(load);
  }

  private moveAsync(guest: IWebViewContents, ask: WebViewAskedAction, offset: number, move: () => void): Promise<JsonObject | null> {
    const waiting = this.findWaitingMove(guest, ask);
    if (!Object.isNull(waiting))
      return waiting.answer;
    if (ask.hasWaited || !this.commit.isPending)
      return this.moveNowAsync(guest, ask, offset, move);
    ask.hasWaited = true;
    const answer = this.moveOnceShownAsync(guest, ask, offset, move);
    const others = (this.waitingMoves.get(guest) ?? []).filter(t => !t.isLike(ask));
    this.waitingMoves.set(guest, [...others, new WebViewWaitingMove(ask, this.navigationCount, this.actionCount, answer)]);
    return answer;
  }

  private findWaitingMove(guest: IWebViewContents, ask: WebViewAskedAction): WebViewWaitingMove | null {
    return ask.hasWaited ? null : this.waitingMoves.get(guest)?.find(t => t.takes(ask, this.navigationCount)) ?? null;
  }

  private waitsForPage(guest: IWebViewContents, ask: WebViewAskedAction): boolean {
    return !ask.hasWaited && (this.commit.isPending || !Object.isNull(this.findWaitingMove(guest, ask)));
  }

  private async moveOnceShownAsync(guest: IWebViewContents, ask: WebViewAskedAction, offset: number, move: () => void): Promise<JsonObject | null> {
    const count = this.navigationCount;
    this.pendingCount += 1;
    await this.commit.waitBrieflyAsync();
    this.pendingCount -= 1;
    if (ask.isOvertaken())
      return OpenWebView.started();
    if (this.isClosed)
      return null;
    if (this.guest !== guest || guest.isDestroyed())
      return this.actOnNewPageAsync(ask);
    return this.navigationCount === count ? this.moveNowAsync(guest, ask, offset, move) : OpenWebView.started();
  }

  private moveNowAsync(guest: IWebViewContents, ask: WebViewAskedAction, offset: number, move: () => void): Promise<JsonObject | null> {
    const { policy, isPersons } = ask;
    const address = guest.readHistoryEntry(offset);
    if (isPersons && !Object.isNull(address) && !Object.isNull(this.file) && this.knowsFile(address))
      return this.reopenFileAsync(guest, ask, this.file, address, move, offset);
    return this.startAskedAsync(guest, ask, () => this.moveAsync(guest, ask, offset, move), () => guest.readHistoryEntry(offset) ?? String.empty, (url, network) => {
      this.isCrashed = false;
      this.navigationCount += 1;
      this.boxes.noteHistoryMove();
      const load = this.startLoad(guest, isPersons, () => {
        this.loadingPolicy = policy;
        this.expectLocal(url, this.ledAgain(url, policy), network);
        move();
      }, this.loads.take(), false);
      return OpenWebView.started(load);
    });
  }

  private stayOn(guest: IWebViewContents): void {
    this.stayBoxes();
    this.focus.noteStop(guest);
  }

  private async startAskedAsync(guest: IWebViewContents, ask: WebViewAskedAction, moveAsync: (() => Promise<JsonObject | null>) | null, readUrl: () => string,
    start: (url: string, network: WebViewLocalGrant | null) => JsonObject): Promise<JsonObject | null> {
    const { policy, isPersons } = ask;
    const links = this.followedLinks;
    for (let url = readUrl(); url.length > 0; url = readUrl()) {
      this.pendingCount += 1;
      const navigations = this.navigationCount;
      const opening = await this.reachOpeningAsync(url, policy);
      const reach = opening instanceof WebViewLocalGrant ? WebViewReach.Reached : opening;
      const leaving = reach !== WebViewReach.Reached || ask.isOvertaken() ? null : this.leavesAsync(guest, url, policy, isPersons, Object.isNull(moveAsync) ? null : url);
      const leaves = this.leaveCount;
      const allows = !Object.isNull(leaving) && await leaving;
      const waits = !Object.isNull(moveAsync) && this.waitsForPage(guest, ask);
      if (this.guest === guest && !guest.isDestroyed() && allows && !waits && !ask.isOvertaken() && OpenWebView.originOf(readUrl()) === OpenWebView.originOf(url)) {
        this.pendingCount -= 1;
        return start(readUrl(), opening instanceof WebViewLocalGrant ? opening : null);
      }
      this.pendingCount -= 1;
      if (ask.isOvertaken() || allows) {
        if (allows && this.navigationCount === navigations && this.leaveCount === leaves && this.followedLinks === links)
          this.stayOn(guest);
        if (ask.isOvertaken())
          return OpenWebView.started();
      }
      if (this.guest !== guest || guest.isDestroyed())
        return this.actOnNewPageAsync(ask);
      if (!allows && !waits && OpenWebView.originOf(readUrl()) === OpenWebView.originOf(url))
        return this.answerRefusal(url, policy, reach);
      if (!Object.isNull(moveAsync))
        return moveAsync();
    }
    return OpenWebView.noHistory();
  }

  private async leavesAsync(guest: IWebViewContents, url: string, policy: WebViewNavigationPolicy, isPersons: boolean, move: string | null,
    endsScript: boolean = false): Promise<boolean> {
    this.leaveCount += 1;
    if (this.guest === guest) {
      this.leaveBoxes(isPersons, move);
      await this.focus.endForLoadAsync(guest, new URL(url).href);
    }
    if ((endsScript || (isPersons && guest.sharesProcess())) && this.guest === guest && !this.isCrashed && guest.getURL().length > 0
      && await this.stuckPage.freeAsync(guest))
      this.log(Resources.formatWebViewStuckScriptEnded(this.info.id));
    const isPermitted = this.acceptsFile(url, policy) || this.permits(url, policy);
    if (!isPermitted && this.guest === guest)
      this.stayOn(guest);
    return isPermitted;
  }

  private static readMove(guest: IWebViewContents, url: string): string | null {
    const address = new URL(url).href;
    return address === guest.getURL() ? null : address;
  }

  private admits(request: IWebViewRequest, policy: WebViewNavigationPolicy, local: string | null): boolean {
    if (request.resourceType === Resources.mainFrameResource)
      return this.permits(request.url, policy, local);
    return request.resourceType === Resources.subFrameResource ? this.permitsFrame(request.url, policy, local)
      : this.check.allowsRequest(request.url, [...policy.origins, ...WebViewLocalAccess.listed(local)], !Object.isNull(policy.permission));
  }

  private permitsFrame(url: string, policy: WebViewNavigationPolicy, local: string | null): boolean {
    return this.check.allowsNavigation(url, [...policy.origins, ...WebViewLocalAccess.listed(local)], true, !Object.isNull(policy.permission));
  }

  private permits(url: string, policy: WebViewNavigationPolicy, local: string | null = this.local.offers(url, policy)): boolean {
    const isPublic = !Object.isNull(policy.permission);
    const opened = WebViewLocalAccess.listed(local);
    return (!isPublic || policy.permission === this.policy.permission)
      && this.check.allowsNavigation(url, [...policy.origins, ...opened], false, isPublic)
      && (policy === this.policy || this.check.allowsNavigation(url, [...this.policy.origins, ...opened], false, !Object.isNull(this.policy.permission)));
  }

  private canOpenNetwork(policy: WebViewNavigationPolicy): boolean {
    return this.offersNetwork && !policy.isFromAgent && policy.opensNames && !Object.isNull(policy.permission) && policy.permission === this.policy.permission
      && !this.isControlAsked && !this.isControlled && !this.followsAgentInput();
  }

  private async reachOpeningAsync(url: string, policy: WebViewNavigationPolicy, followsWindowLink: boolean = false): Promise<WebViewReach | WebViewLocalGrant> {
    const parsed = URL.parse(url);
    if (Object.isNull(parsed) || (!Object.isNull(policy.lead) && !policy.isFromAgent && !followsWindowLink) || !this.offersNetwork
      || !this.check.allowsNetworkName(parsed) || !this.permits(url, policy))
      return this.reachAsync(url, policy);
    const cached = await this.session.resolveHostAsync(parsed.hostname).catch(() => []);
    let addresses = cached;
    if (!cached.every(t => isIP(t) !== 0 && WebViewOriginCheck.classify(t) === WebAddressKind.Public)) {
      addresses = await this.session.resolveHostAsync(parsed.hostname, true).catch(() => []);
      if (addresses.length === 0)
        return WebViewReach.Refused;
    }
    if (!WebViewLocalAddresses.arePrivate(addresses))
      return OpenWebView.reachOf(this.allowsAddresses(url, policy, true, [], addresses));
    const route = await this.readRouteAsync(url);
    if (route !== WebViewReach.Reached || !this.check.allowsNetworkName(parsed) || !this.permits(url, policy))
      return WebViewReach.Refused;
    const approval = this.canOpenNetwork(followsWindowLink ? policy.openingLocal(true) : policy) ? null : policy.networkSites.get(parsed.origin);
    if (Object.isUndefined(approval) || !Object.isNull(approval) && this.policy.networkSites.get(parsed.origin) !== approval)
      return WebViewReach.NetworkSiteRequired;
    return new WebViewLocalGrant(parsed.origin, new Set(addresses.map(t => WebViewLocalAddresses.plain(t))), true, approval);
  }

  private async reachAsync(url: string, policy: WebViewNavigationPolicy): Promise<WebViewReach> {
    if (this.acceptsFile(url, policy))
      return WebViewReach.Reached;
    return this.permits(url, policy) ? await this.connectAsync(url, policy, true, this.local.offers(url, policy)) : WebViewReach.Refused;
  }

  private static reachOf(reaches: boolean): WebViewReach {
    return reaches ? WebViewReach.Reached : WebViewReach.Refused;
  }

  private answerRefusal(url: string, policy: WebViewNavigationPolicy, reach: WebViewReach): JsonObject {
    const isUnreachable = reach !== WebViewReach.Reached && this.mayReach(url, policy, this.local.offers(url, policy));
    return new WebViewNavigation(WebViewNavigationKind.Refused, OpenWebView.originOf(url), isUnreachable, isUnreachable && reach === WebViewReach.Proxied, null,
      this.check.usesPort(url), isUnreachable && reach === WebViewReach.NetworkSiteRequired).toJson();
  }

  private mayReach(url: string, policy: WebViewNavigationPolicy, local: string | null): boolean {
    return this.permits(url, policy, local) && this.mayLookUp(url, policy, local);
  }

  private mayLookUp(url: string, policy: WebViewNavigationPolicy, local: string | null): boolean {
    return !this.check.isUnlimited && [policy, this.policy].every(t => this.check.allowsLookup(url, [...t.origins, ...WebViewLocalAccess.listed(local)]));
  }

  private async connectAsync(url: string, policy: WebViewNavigationPolicy, isDocument: boolean, local: string | null,
    request: IWebViewRequest | null = null): Promise<WebViewReach> {
    const parsed = new URL(url);
    if (!Resources.webViewSchemes.includes(parsed.protocol) && !Resources.webViewSocketSchemes.has(parsed.protocol))
      return WebViewReach.Reached;
    if (!Object.isNull(request) && !Object.isNull(this.local.networkGrant(request)))
      return this.reachNameAsync(parsed, parsed.origin, request);
    return !Object.isNull(local) && WebViewLocalNames.covers(parsed) ? this.reachNameAsync(parsed, local, request)
      : OpenWebView.reachOf(await this.connectsAsync(parsed, policy, isDocument, WebViewLocalAccess.listed(local)));
  }

  private async connectsAsync(parsed: URL, policy: WebViewNavigationPolicy, isDocument: boolean, opened: readonly string[]): Promise<boolean> {
    const url = parsed.href;
    const host = parsed.hostname.replace(Resources.webViewBracketsPattern, String.empty);
    if (this.check.isUnlimited)
      return this.check.isPastEndpointsAsync(url);
    const addresses = isIP(host) !== 0 ? [host] : await this.session.resolveHostAsync(host).catch(() => []);
    return this.allowsAddresses(url, policy, isDocument, opened, addresses);
  }

  private allowsAddresses(url: string, policy: WebViewNavigationPolicy, isDocument: boolean, opened: readonly string[], addresses: readonly string[]): boolean {
    if (addresses.length === 0 && !Object.isNull(policy.permission)
      && !(isDocument ? this.check.allowsNavigation(url, [...policy.origins, ...opened], false) : this.check.allowsRequest(url, [...policy.origins, ...opened])))
      return false;
    return addresses.every(t => this.check.allowsConnection(url, [...policy.origins, ...opened], t)
      && (policy === this.policy || this.check.allowsConnection(url, [...this.policy.origins, ...opened], t)));
  }

  private async reachNameAsync(url: URL, origin: string, request: IWebViewRequest | null): Promise<WebViewReach> {
    const isSocket = request?.resourceType === Resources.webSocketResource;
    const grant = Object.isNull(request) ? null : this.local.networkGrant(request);
    const isNetwork = !Object.isNull(grant);
    const [found, route] = await Promise.all([this.session.resolveHostAsync(url.hostname, isSocket || isNetwork).catch(() => []), this.readRouteAsync(url.href)]);
    if (route !== WebViewReach.Reached)
      return route;
    if (!(isNetwork ? WebViewLocalAddresses.arePrivate(found) : this.localAddresses.accepts(found)))
      return WebViewReach.Refused;
    const addresses = found.map(t => WebViewLocalAddresses.plain(t));
    if (!Object.isNull(request)) {
      if (grant instanceof WebViewNetworkDependency && this.keepsNetworkAccess(request, grant))
        grant.noteAddresses(addresses);
      else if (!Object.isNull(grant) && !(grant instanceof WebViewNetworkDependency) && url.protocol === Resources.secureScheme
        && request.resourceType !== Resources.mainFrameResource && !isSocket && this.local.holds(request)
        && this.keepsNetworkAccess(request, grant) && this.certificates?.isUntrusted(grant.origin) !== true)
        this.local.rememberPeers(request, addresses);
      return OpenWebView.reachOf(this.local.reaches(request, addresses) && (!isSocket || this.local.holds(request)));
    }
    this.local.noteFound(origin, addresses);
    return WebViewReach.Reached;
  }

  private async readRouteAsync(url: string): Promise<WebViewReach> {
    const route = await this.session.resolveProxyAsync(url).catch(() => null);
    return Object.isNull(route) ? WebViewReach.Refused : route === Resources.directProxy ? WebViewReach.Reached : WebViewReach.Proxied;
  }

  private findPagePolicy(request: IWebViewRequest, isRedirect: boolean): WebViewNavigationPolicy {
    const policy = isRedirect
      ? this.pagePolicies.get(request.id) ?? this.loadingPolicy ?? new WebViewNavigationPolicy(this.policy.origins)
      : (this.loadingPolicy ?? this.policy).ledBy(this.takeLead(request.url));
    return Object.isNull(policy.lead) && Object.isNull(this.check.findLocalOrigin(request.url)) ? policy.ledBy(new WebViewPageLead(null, null)) : policy;
  }

  private takeLead(url: string): WebViewPageLead | null {
    const asked = this.askedPage;
    this.askedPage = null;
    return asked?.isAt(url) === true ? asked.lead : this.led.findLead(url);
  }

  private ledAgain(url: string, policy: WebViewNavigationPolicy): WebViewNavigationPolicy {
    return policy.ledBy(this.led.findLead(url) ?? policy.lead);
  }

  private expectLocal(url: string, policy: WebViewNavigationPolicy, network: WebViewLocalGrant | null = null): void {
    this.askedPage = new WebViewAskedPage(url, policy.lead);
    this.expectGrant(url, policy, network);
  }

  private expectGrant(url: string, policy: WebViewNavigationPolicy, network: WebViewLocalGrant | null): void {
    if (url === Resources.blankPage)
      this.networkDocument ??= this.pendingNetworkOrigin;
    if (!Object.isNull(network) && network.origin !== URL.parse(url)?.origin)
      network = null;
    this.local.expect(url, policy, network);
    this.pendingNetworkOrigin = network?.origin ?? this.pendingNetworkOrigin;
    if (this.needsNetworkReopen) {
      this.end(WebViewFailureKind.NotAllowed);
      this.endAttachWaits(WebViewFailureKind.NotAllowed);
    }
    if (this.local.opensName)
      this.closePopUp();
  }

  private endRefusedLoad(requestId: number): void {
    this.endAskedLoad(requestId);
    if (!Object.isNull(this.guest))
      this.focus.noteRefused(this.guest, requestId);
  }

  private refuseLoad(request: IWebViewRequest, isRedirect: boolean, reach: WebViewReach, mayReach: () => boolean): void {
    this.endRefusedLoad(request.id);
    if (request.resourceType === Resources.mainFrameResource) {
      const isUnreachable = mayReach();
      this.answerInOrder(this.guest, null, () => this.emitRefusedNavigation(request.url, isRedirect, false, isUnreachable && mayReach(), reach));
    }
    if (request.resourceType === Resources.subFrameResource)
      this.refuseFrame(request.frame ?? null, request.url, isRedirect, null);
  }

  private judgeFrame(guest: IWebViewContents, navigation: IFrameNavigation): void {
    if (!this.isBound(guest))
      return navigation.preventDefault();
    if (WebViewPdfViewer.allowsNavigation(navigation))
      return;
    if (!navigation.isMainFrame && this.takesRefusedPage(navigation))
      return;
    const pressed = this.pressedLink;
    const local = this.local.findNavigation(navigation, this.policy);
    const isOwn = !Object.isNull(navigation.frame) && navigation.initiator?.frameTreeNodeId === navigation.frame.frameTreeNodeId;
    const isSentAgain = this.isFormSentAgain && navigation.url === guest.getURL();
    if (navigation.isMainFrame) {
      this.pendingLoad = null;
      this.isFormSentAgain = false;
      this.lastPress = undefined;
      this.pressedLink = null;
      this.networkLink = null;
      if (this.askedLoad?.outlasts(navigation.url, this.inputCount) !== true)
        this.askedLoad = null;
      this.downloads.expect(null);
      this.permissions.expect(null, null);
    }
    if (navigation.isMainFrame ? this.permits(navigation.url, this.policy, local) : this.permitsFrame(navigation.url, this.policy, local)) {
      const isPersonal = isOwn && this.canOpenNetwork(this.personPolicy);
      this.local.startNavigation(navigation, local, isPersonal && this.isPagePressed(), isPersonal);
      if (navigation.isMainFrame) {
        this.leaveLink();
        this.pendingLoad = new WebViewPendingLoad(null, false, isOwn ? this.provePress(false, () => Promise.resolve(null)) : null);
        this.loadingPolicy = this.policy;
        const initiator = WebViewFrameValues.readOne(() => navigation.initiator?.origin) ?? String.empty;
        const target = this.check.findLocalOrigin(navigation.url);
        if (!Object.isNull(target) && Object.isNull(this.check.findLocalOrigin(initiator)))
          this.led.note(navigation.url);
        this.askedPage = new WebViewAskedPage(navigation.url, initiator === target ? null : this.led.findLead(navigation.url));
        const isFromLink = pressed === navigation.url && this.hasLinkPress() && isOwn;
        this.boxes.notePageLoad((isSentAgain || isFromLink) && !this.isControlAsked);
        if (isFromLink) {
          if (this.canOpenNetwork(this.personPolicy) && this.check.allowsNetworkName(new URL(navigation.url)))
            this.networkLink = this.askedPage;
          this.followedLinks += 1;
          this.emit(WebViewEventKind.LinkPressed, { [Resources.addressField]: pressed });
        }
      }
      return;
    }
    navigation.preventDefault();
    this.followFrameLoads(guest, this.frameLoads.end(navigation.frame?.frameTreeNodeId));
    if (navigation.isMainFrame) {
      this.focus.noteRefused(guest, null);
      const proof = isOwn ? this.provePress(false, t => this.takePressedLinkAsync(guest, navigation.url, t)) : null;
      if (!this.followsAppLink(guest, navigation.url, proof, () => this.emitRefusedNavigation(navigation.url, false, false)))
        this.answerInOrder(guest, this.readLink(guest, navigation.url), isFromPress => this.emitRefusedNavigation(navigation.url, false, isFromPress));
    }
    else
      this.refuseFrame(navigation.frame, navigation.url, false, navigation.initiator ?? null);
  }

  private takesRefusedPage(navigation: IFrameNavigation): boolean {
    const frame = navigation.frame?.frameTreeNodeId;
    if (Object.isUndefined(frame))
      return false;
    const page = this.refusedPages.get(frame);
    this.refusedPages = new Map([...this.refusedPages].filter(([key]) => key !== frame));
    this.admittedPages = new Map([...this.admittedPages].filter(([key]) => key !== frame));
    if (page !== navigation.url || navigation.initiator?.frameTreeNodeId !== frame)
      return false;
    const kept = [...this.admittedPages].slice(1 - Resources.refusedPageLimit);
    this.admittedPages = new Map([...kept, [frame, page]]);
    return true;
  }

  private takesAdmittedPage(request: IWebViewRequest): boolean {
    const frame = request.frame?.frameTreeNodeId;
    if (Object.isUndefined(frame))
      return false;
    const page = this.admittedPages.get(frame);
    this.admittedPages = new Map([...this.admittedPages].filter(([key]) => key !== frame));
    return page === request.url;
  }

  private refuseFrame(frame: IWebViewFrame | null, url: string, isRedirect: boolean, initiator: IWebViewFrame | null): void {
    if (Object.isNull(frame))
      return;
    const origin = OpenWebView.originOf(url);
    this.emit(WebViewEventKind.FrameNavigationRefused,
      { [Resources.addressField]: url, [Resources.originField]: origin, [Resources.isRedirectField]: isRedirect, [Resources.frameIdField]: frame.frameTreeNodeId });
    const isOwn = !isRedirect && initiator?.frameTreeNodeId === frame.frameTreeNodeId;
    const shown = origin === Resources.nullOrigin ? url : origin;
    const page = this.refusedPage.format(isOwn ? shown : null, randomUUID());
    const kept = [...this.refusedPages].filter(([key]) => key !== frame.frameTreeNodeId).slice(1 - Resources.refusedPageLimit);
    this.refusedPages = new Map([...kept, [frame.frameTreeNodeId, page]]);
    void frame.executeJavaScript(Resources.formatRefusedPageScript(page)).catch(() => undefined);
  }

  private noteLoadEnd(guest: IWebViewContents): void {
    this.loadStop.end(guest);
    if (!this.isBound(guest))
      return;
    this.endCommits();
    this.sound.noteRest();
    this.endNavigation();
    this.watchLinks(guest);
    this.endPageLoad(guest);
    void this.favicon.noteStopAsync(guest);
    if (this.isLoading(guest))
      return;
    this.pendingLoad?.dropPress();
    this.signIns?.noteStop();
    this.loads.noteStop();
    if (this.loadDroppedAgain())
      return;
    if (this.file?.access.address === SavedPageLocation.pageOf(guest.getURL()) && this.file.takeFailure())
      this.emit(WebViewEventKind.LoadFailed, {
        [Resources.addressField]: this.shownAddress(guest.getURL()),
        [Resources.codeField]: Resources.savedPageFailureCode,
        [Resources.descriptionField]: this.file.isClosed ? Resources.closedPageFailure : Resources.savedPageFailure
      });
    this.boxes.noteStop();
    if (!this.boxes.isAway)
      this.popUpBoxes?.stay();
    this.askedLoad = null;
    this.pendingNetworkOrigin = null;
    this.local.endLoad();
    this.focus.noteStop(guest);
    const network = this.replacementNetwork;
    this.replacementNetwork = null;
    if (this.replacement.takeEmpty(guest))
      this.reload(guest, guest.getURL(), this.personPolicy, false, network);
  }

  private noteStart(guest: IWebViewContents, navigation: IWindowNavigation): void {
    if (navigation.isMainFrame && !navigation.isSameDocument) {
      this.refusedPages = new Map();
      this.admittedPages = new Map();
    }
    if (this.isBound(guest) && navigation.isMainFrame && !navigation.isSameDocument) {
      if (navigation.url !== Resources.blankPage || !Object.isNullOrUndefined(navigation.initiator))
        this.networkBlank = null;
      this.file?.access.noteStart(navigation);
      this.appLinks?.leave();
      this.certificates?.leave();
      this.signIns?.noteStart();
      this.sound.noteStart(navigation.url);
      this.isNavigating = true;
      if (!Object.isNullOrUndefined(navigation.initiator))
        this.pendingLoad = new WebViewPendingLoad(null);
      if (this.boxes.mayStillLeave && Object.isNullOrUndefined(navigation.initiator))
        this.leaveBoxes(false, null);
      this.boxes.noteStart();
      this.noteLeave();
      this.focus.noteStart(guest, navigation.url);
      if (this.isLoadUntold && navigation.url !== Resources.blankPage) {
        this.state = String.empty;
        this.reportState();
      }
    }
    if (this.isBound(guest) && !navigation.isMainFrame && !navigation.isSameDocument && !Object.isNullOrUndefined(navigation.frame)) {
      this.frameLoads.start(navigation.frame);
      if (this.pdfViewer.isWaiting)
        this.reportState();
    }
    if (this.isBound(guest) && !navigation.isMainFrame && Object.isNullOrUndefined(navigation.initiator))
      this.boxes.noteFrameStart();
    if (this.isBound(guest) && navigation.isMainFrame && !navigation.isSameDocument && OpenWebView.isSourceDocument(navigation.url))
      this.answerInOrder(guest, null, () => this.emitRefusedNavigation(navigation.url, false, false));
  }

  private askForWindow(guest: IWebViewContents, details: IWindowOpenDetails): void {
    if (this.followsWindowLink(guest, details.url))
      return;
    const now = this.now();
    if (!this.takesWindowRequest(details.url, now))
      return this.refuse(Resources.newWindowRequest);
    const origin = URL.parse(details.referrer.url)?.origin ?? Resources.nullOrigin;
    const form = this.sentForms.keep(details, now, !Object.isNull(this.check.findLocalOrigin(details.url)));
    const request: JsonObject = {
      [Resources.addressField]: details.url,
      [Resources.hadRecentInputField]: this.hadInput(now),
      [Resources.originField]: origin === Resources.nullOrigin ? null : origin,
      ...Object.isUndefined(details.disposition) ? {} : { [Resources.dispositionField]: details.disposition },
      ...Object.isNull(form) ? {} : { [Resources.formField]: form },
      [Resources.fromPressField]: this.takePress(now)
    };
    const press = this.linkPress;
    const documents = this.documentCount;
    const controls = this.controlled;
    const relays = this.relays;
    const permission = this.policy.permission;
    const holds = (): boolean => !Object.isNull(press) && this.now() - press.at <= Resources.sentFormMilliseconds
      && !this.isClosed && this.isBound(guest) && !guest.isDestroyed() && this.documentCount === documents && this.controlled === controls
      && this.relays === relays && this.policy.permission === permission && this.canOpenNetwork(this.personPolicy);
    const eligible = holds() && this.isPagePressed() && this.hasLinkPress() && Object.isNullOrUndefined(details.postBody) && Object.isNull(form)
      && Resources.tabDispositions.includes(details.disposition ?? String.empty);
    const link = eligible && !Object.isNull(press) ? this.takePressedLinkAsync(guest, details.url, press).then(t => t === true) : this.readLink(guest, details.url);
    this.answerInOrder(guest, link, isFromLink => {
      const id = isFromLink && eligible && holds() && this.linkPress === press && this.hasLinkPress() ? randomUUID() : null;
      if (!Object.isNull(id)) {
        for (const oldest of [...this.windowLinks.keys()].slice(0, Math.max(0, this.windowLinks.size + 1 - Resources.newWindowRequestLimit)))
          this.windowLinks.delete(oldest);
        this.windowLinks.set(id, (url, source) => url === details.url && source === request[Resources.originField] && holds());
      }
      this.emit(WebViewEventKind.NewWindowRequested, { ...request, [Resources.fromLinkField]: isFromLink, ...Object.isNull(id) ? {} : { [Resources.linkPressField]: id } });
    });
  }

  private takesWindowRequest(url: string, now: number): boolean {
    this.windowRequests = this.windowRequests.filter(t => now - t < Resources.newWindowRequestMilliseconds);
    if (!this.declaration.newWindows || this.windowRequests.length >= Resources.newWindowRequestLimit || url.length > Resources.webViewAddressLimit)
      return false;
    this.windowRequests = [...this.windowRequests, now];
    return true;
  }

  private takesPopUp(details: IWindowOpenDetails): boolean {
    const now = this.now();
    const asked = (details.features ?? String.empty).trim();
    const features = asked.split(Resources.featureSeparator).map(t => t.split(Resources.featureValueSeparator, 1).join(String.empty).trim().toLowerCase());
    const isPressed = !Object.isUndefined(this.lastPress) && now - this.lastPress <= Resources.recentInputMilliseconds && this.pressRelays === this.relays
      && this.relayedInputs === 0;
    if (!this.declaration.popUps || details.disposition !== Resources.newWindowDisposition || asked.length === 0 || features.some(t => Resources.noOpenerFeatures.includes(t))
      || !Object.isNull(this.popUp) || this.local.opensName || details.url.length > Resources.webViewAddressLimit || !isPressed
      || !(details.url.length === 0 || !Object.isNull(this.local.offersPage(details.url, this.policy)) || this.permits(details.url, this.policy)))
      return false;
    this.lastPress = undefined;
    this.popUpAddresses.note(details.url);
    return true;
  }

  private openFileChooser(guest: IWebViewContents, params: unknown, sessionId: string): void {
    if (!this.isControlAsked && this.fileChooser.isAskingFor(params, sessionId))
      return;
    if (!this.takesFileChooser())
      return this.refuse(Resources.fileChooserRequest);
    const isAllowed = (): boolean => this.isBound(guest) && !guest.isDestroyed() && !this.isClosed && !this.isControlAsked;
    void this.fileChooser.chooseAsync(guest, params, sessionId, isAllowed).then(refused => {
      this.lastPress = undefined;
      this.lastNewPress = undefined;
      if (!Object.isNull(refused) && !this.isClosed)
        this.refuse(refused);
    });
  }

  private noteFilesGiven(): void {
    if (!this.isClosed)
      this.emit(WebViewEventKind.FilesGiven, { [Resources.originField]: this.readPageOrigin() });
  }

  private takesFileChooser(): boolean {
    const press = this.lastNewPress;
    if (!this.declaration.fileUploads || this.isControlAsked || Object.isUndefined(press) || this.now() - press > Resources.recentInputMilliseconds ||
      this.pressRelays !== this.relays || this.relayedInputs > 0)
      return false;
    this.lastPress = undefined;
    this.lastNewPress = undefined;
    return true;
  }

  private startPopUp(guest: IWebViewContents, window: IPopUpWindow): void {
    this.popUp = window;
    this.popUpBoxes = new WebViewPopUpBoxes(window, () => !this.isControlAsked, t => this.refuse(Resources.boxRequest, t), this.waitAsync, this.now);
    window.on(Resources.closedEvent, () => {
      if (this.popUp !== window)
        return;
      this.popUp = null;
      this.popUpBoxes = null;
    });
    this.openPopUp(window);
    if (!this.isBound(guest) || this.isClosed)
      this.closePopUp();
  }

  private closePopUp(): void {
    const window = this.popUp;
    this.popUpBoxes?.close();
    this.popUpBoxes = null;
    this.popUp = null;
    if (!Object.isNull(window) && !window.isDestroyed())
      window.close();
  }

  private leaveBoxes(isPersons: boolean, move: string | null): void {
    this.boxes.leave(isPersons && !this.isControlAsked, move);
    this.popUpBoxes?.leave();
  }

  private stayBoxes(): void {
    this.boxes.stay();
    this.popUpBoxes?.stay();
  }

  private readLink(guest: IWebViewContents, address: string): Promise<boolean> | null {
    return this.hasLinkPress() ? this.takeLinkAsync(guest, address) : null;
  }

  private hasLinkPress(): boolean {
    return !Object.isUndefined(this.lastLinkPress) && this.now() - this.lastLinkPress <= Resources.recentInputMilliseconds;
  }

  private answerInOrder(guest: IWebViewContents | null, link: Promise<boolean> | null, answer: (isFromLink: boolean) => void): void {
    if (Object.isNull(link) && this.pendingAnswers === 0)
      return answer(false);
    this.pendingAnswers += 1;
    const read = link ?? Promise.resolve(false);
    this.linkAnswers = this.linkAnswers.then(async () => {
      const isFromLink = await read;
      this.pendingAnswers -= 1;
      if (this.guest === guest)
        answer(isFromLink);
    });
  }

  private async takeLinkAsync(guest: IWebViewContents, address: string): Promise<boolean> {
    const relays = this.relays;
    const taken = await guest.executeJavaScriptInNamedWorld(Resources.linkRecordWorld, Resources.formatTakeLinkScript(address)).catch(() => false);
    return taken === true && this.relays === relays;
  }

  private async takePressedLinkAsync(guest: IWebViewContents, address: string, press: WebViewLinkPress): Promise<boolean | null> {
    const relays = this.relays;
    const taken = await guest.executeJavaScriptInNamedWorld(Resources.linkRecordWorld, Resources.formatTakePressedLinkScript(address, press.number)).catch(() => null);
    return Object.isBoolean(taken) && this.relays === relays ? taken : null;
  }

  private countPress(now: number): void {
    this.pressCount += 1;
    this.linkPress = this.isControlAsked ? null : new WebViewLinkPress(now, this.pressCount);
    if (!Object.isNull(this.appLinks) || this.offersNetwork && this.declaration.newWindows)
      void this.guest?.executeJavaScriptInNamedWorld(Resources.linkRecordWorld, Resources.formatNotePressScript(this.pressCount)).catch(() => undefined);
  }

  private static forgetLink(guest: IWebViewContents): void {
    void guest.executeJavaScriptInNamedWorld(Resources.linkRecordWorld, Resources.forgetLinkScript).catch(() => undefined);
  }

  private static expectKeys(guest: IWebViewContents): void {
    void guest.executeJavaScriptInNamedWorld(Resources.linkRecordWorld, Resources.expectKeysScript).catch(() => undefined);
  }

  private watchLinks(guest: IWebViewContents): void {
    void guest.executeJavaScriptInNamedWorld(Resources.linkRecordWorld, Resources.linkRecordScript).catch(() => undefined);
  }

  private hadInput(now: number): boolean {
    return !Object.isUndefined(this.lastInput) && now - this.lastInput <= Resources.recentInputMilliseconds;
  }

  private readPageOrigin(): string {
    const guest = this.guest;
    return OpenWebView.originOf(Object.isNull(guest) || guest.isDestroyed() ? String.empty : guest.getURL());
  }

  private readOrigin(): string | null {
    const guest = this.guest;
    return Object.isNull(guest) || guest.isDestroyed() ? null : guest.readOrigin();
  }

  private leaveLink(): void {
    this.networkLink = null;
    this.pendingLoad?.dropPress();
    this.appLinks?.leave();
  }

  private noteRelay(): void {
    this.local.leaveSignIn();
    this.windowLinks.clear();
    this.relays += 1;
    this.menu.noteAgentInput();
    this.lastRelay = this.now();
    this.forgetLinkPress();
  }

  private forgetLinkPress(): void {
    this.linkPress = null;
    this.leaveLink();
  }

  private askSignIn(guest: IWebViewContents, request: WebViewSignInRequest, answer: (name?: string, password?: string) => void): boolean {
    if (Object.isNull(this.signIns) || !(request.isPage ? request.isFor(this.pageLoad?.url ?? String.empty) : this.isShown))
      return false;
    return this.signIns.ask(request, guest.getURL(), this.certificates?.isUntrusted(request.origin) !== true, answer);
  }

  private leaveQuestions(): void {
    this.permissions.leave();
    this.signIns?.end();
    this.forgetLinkPress();
  }

  private followsWindowLink(guest: IWebViewContents, address: string): boolean {
    const proof = this.hasLinkPress() && WebViewAppLinkPolicy.judge(address) !== WebViewAppLinkKind.Refused ? this.provePress(true, t => this.takePressedLinkAsync(guest, address, t)) : null;
    return this.followsAppLink(guest, address, proof, () => this.refuse(Resources.newWindowRequest));
  }

  private provePress(needsLink: boolean, takeLinkAsync: (press: WebViewLinkPress) => Promise<boolean | null>): WebViewPressProof | null {
    const press = this.linkPress;
    if (Object.isNull(this.appLinks) || Object.isNull(press) || !this.isPagePressed())
      return null;
    return new WebViewPressProof(press, needsLink, () => takeLinkAsync(press), () => this.isRecent(press.at), () => Object.isNull(this.linkPress));
  }

  private followsAppLink(guest: IWebViewContents, address: string, proof: WebViewPressProof | null, refuse: () => void): boolean {
    const links = this.appLinks;
    const origin = this.readOrigin();
    if (Object.isNull(links) || Object.isNull(proof) || Object.isNull(origin) || !WebViewOriginCheck.isSiteOrigin(origin)
      || WebViewAppLinkPolicy.judge(address) === WebViewAppLinkKind.Refused || !proof.isRecent)
      return false;
    this.lastPress = undefined;
    this.linkPress = this.linkPress === proof.press ? null : this.linkPress;
    this.pendingLoad?.dropPress();
    void this.followAppLinkAsync(guest, links, address, origin, proof, refuse);
    return true;
  }

  private async followAppLinkAsync(guest: IWebViewContents, links: WebViewAppLinks, address: string, origin: string, proof: WebViewPressProof,
    refuse: () => void): Promise<void> {
    const documents = this.documentCount;
    const isFollowed = await links.followAsync(address, origin, proof);
    if (!isFollowed && this.isBound(guest) && this.documentCount === documents)
      refuse();
  }

  private async focusPageAsync(): Promise<void> {
    await this.guest?.executeJavaScriptInNamedWorld(Resources.permissionWorld, Resources.pageFocusScript).catch(() => undefined);
  }

  private async wasFramePressedAsync(request: IWebViewPermissionRequest): Promise<boolean> {
    const guest = this.guest;
    return !Object.isNull(guest) && await this.frameSessions.wasPressedAsync(guest, request) && this.isBound(guest);
  }

  private async isAskedByPressAsync(request: IWebViewPermissionRequest): Promise<boolean> {
    return this.isPagePressed() && await this.wasFramePressedAsync(request) && this.isPagePressed();
  }

  private isPagePressed(): boolean {
    return !this.isControlAsked && this.relayedInputs === 0 && this.isRecent(this.lastPagePress) && !this.isRecent(this.lastRelay);
  }

  private isRecent(time: number | undefined): boolean {
    return !Object.isUndefined(time) && this.now() - time <= Resources.recentInputMilliseconds;
  }

  private followsAgentInput(): boolean {
    return !Object.isUndefined(this.lastRelay) && this.now() - this.lastRelay < Resources.agentInputMemory;
  }

  private takePress(now: number): boolean {
    const isFromPress = !Object.isUndefined(this.lastPress) && now - this.lastPress <= Resources.recentInputMilliseconds;
    this.lastPress = undefined;
    return isFromPress;
  }

  private settleInput(guest: IWebViewContents, press: symbol | null, release: symbol | null, isUncounted: boolean): void {
    this.relayedInputs -= 1;
    this.lastRelay = this.now();
    this.relayedPresses = this.relayedPresses.filter(t => t !== press);
    this.relayedReleases = this.relayedReleases.filter(t => t !== release);
    if (isUncounted)
      this.uncountedInputs -= 1;
    if (!guest.isDestroyed())
      OpenWebView.forgetLink(guest);
  }

  private async holdFocusAsync(guest: IWebViewContents): Promise<void> {
    if (!this.focus.isOpen) {
      this.focus.want();
      return;
    }
    const navigated = Promise.withResolvers<void>();
    this.navigationWaits.add(navigated.resolve);
    const held = this.focus.holdAsync(guest);
    void held.then(() => this.navigationWaits.delete(navigated.resolve));
    await Promise.race([held, navigated.promise]);
  }

  private startPageCall(): void {
    this.input(Resources.inputStartKind);
  }

  private endPageCall(): void {
    this.input(Resources.inputEndKind);
  }

  private hasLinkAsync(address: string, isFocusCounted: boolean): Promise<boolean> {
    const guest = this.guest;
    return Object.isNull(guest) ? Promise.resolve(false) : this.frameSessions.hasLinkAsync(guest, address, isFocusCounted);
  }

  private hearTargets(guest: IWebViewContents | null): void {
    guest?.removeListener(Resources.updateTargetUrlEvent, this.noteTarget);
    if (this.link.isWatched)
      guest?.on(Resources.updateTargetUrlEvent, this.noteTarget);
  }

  private noteLinkInput(input: IWebViewInputEvent): void {
    const isPress = input.type === Resources.mouseDownType || Resources.everyFrameKeyTypes.includes(input.type);
    if (!isPress && !this.link.isWatched || this.isAskRelayed(input.type))
      return;
    if (isPress)
      this.link.notePress();
    if (!this.link.isWatched)
      return;
    const { globalX, globalY } = input;
    this.link.notePerson(Object.isUndefined(globalX) || Object.isUndefined(globalY) ? null : new WebViewPoint(globalX, globalY));
  }

  private hearInput(guest: IWebViewContents, input: IWebViewInputEvent): void {
    this.noteLinkInput(input);
    if (input.type === Resources.touchStartType)
      this.menu.noteTouch(this.isAskRelayed(input.type));
    if (!Resources.everyFrameMouseTypes.includes(input.type) && !Resources.everyFrameKeyTypes.includes(input.type))
      this.noteInput(input);
    if (input.type === Resources.gestureScrollUpdateType)
      this.dropHeld();
    if (input.type === Resources.mouseWheelType)
      this.noteMouseOver();
    if (input.type === Resources.gestureScrollBeginType)
      this.historySwipe.begin();
    if (input.type === Resources.gestureScrollEndType)
      this.historySwipe.settle();
    if (input.type !== Resources.mouseUpType)
      return;
    if (this.relayedReleases.length > 0)
      this.relayedReleases = this.relayedReleases.slice(1);
    else
      this.askRefocus(guest);
  }

  private isHeld(input: IWebViewPointerEvent): boolean {
    if (!Resources.heldMouseTypes.some(t => t === input.type))
      return false;
    const sent = this.mouseReports.match(input);
    return Object.isNull(sent) ? this.uncountedInputs === 0 && this.pressOrder.hold(this, input) : !sent.takes(input);
  }

  private sendRelayedAsync(guest: IWebViewContents, method: string, params: JsonObject, ended: AbortSignal, noteSent: () => void): Promise<unknown> {
    ended.throwIfAborted();
    if (method === Resources.insertTextMethod || method === Resources.dispatchKeyEventMethod)
      return this.frameTyping.sendAsync(guest, method, params, ended, noteSent);
    noteSent();
    const type = method === Resources.dispatchMouseEventMethod
      ? Resources.heldMouseTypes.find(t => Resources.mouseCommandTypes[t] === params[Resources.typeField])
      : undefined;
    if (Object.isUndefined(type))
      return guest.debugger.sendCommand(method, params);
    const button = params[Resources.buttonField];
    const sent = this.mouseReports.expectAgents(type, Object.isString(button) ? String(button) : Resources.noMouseButton);
    return guest.debugger.sendCommand(method, params).finally(() => this.mouseReports.forget(sent));
  }

  private dropHeld(): void {
    this.pressOrder.forget(this);
    this.mouseReports.drop();
  }

  private askRefocus(guest: IWebViewContents): void {
    if (this.refocusGuest === guest)
      return;
    this.refocusGuest = guest;
    void OpenWebView.afterRendererAsync(guest, Promise.resolve()).then(() => {
      if (this.refocusGuest === guest)
        this.refocusGuest = null;
      if (this.guest === guest && guest.isKeyboardOnHost())
        this.input(Resources.inputRefocusKind);
    });
  }

  private leaveHistoryPresses(): void {
    this.historyButton = null;
    this.historyPress.leavePage();
    this.historySwipe.leavePage();
  }

  private static historyScriptOf(declaration: WebViewDeclaration, isMac: boolean): string | null {
    const scripts = [
      ...declaration.history ? [Resources.historyScript] : [],
      ...declaration.history && isMac ? [Resources.historySwipeScript] : [],
      ...declaration.magnify && isMac ? [Resources.magnifyScript] : []
    ];
    return scripts.length === 0 ? null : scripts.join("\n");
  }

  private canStep(action: WebViewAction): boolean {
    const guest = this.guest;
    return !Object.isNull(guest) && !guest.isDestroyed() && (action === WebViewAction.Back ? guest.canGoBack() : guest.canGoForward());
  }

  private maySwipe(): boolean {
    return this.platform === Resources.macPlatform && this.declaration.history && !this.hadRelay() && this.swipesHistory();
  }

  private hadRelay(): boolean {
    return this.relayedInputs > 0 || !Object.isUndefined(this.lastRelay) && this.now() - this.lastRelay < Resources.historyPressMemory;
  }

  private noteMouseOver(): void {
    if (this.platform === Resources.macPlatform)
      this.pressOrder.wheel.noteMouse(this);
  }

  private zoomByWheel(turn: IWebViewWheelTurn): void {
    const step = this.hadRelay() ? 0 : this.wheelSteps.count(turn, this.zoomFactor);
    if (step !== 0)
      this.stepZoomByInput(step);
  }

  private stepZoomByInput(direction: number): void {
    const before = this.zoomFactor;
    if (this.stepZoom(direction) === before && !this.isCrashed)
      this.emit(WebViewEventKind.Zoom, { [Resources.factorField]: before });
  }

  private hearHistoryButton(guest: IWebViewContents, input: IWebViewPointerEvent, isAgents: boolean): void {
    const { button = String.empty } = input;
    const action = Resources.historyButtons.get(button);
    if (Object.isUndefined(action) || !this.declaration.history)
      return;
    const isUp = input.type === Resources.mouseUpType;
    const isWhole = isUp && !isAgents && this.historyButton === button;
    if (!isAgents)
      this.historyButton = isUp ? null : button;
    if (isWhole)
      this.askHistory(guest, button, action);
    else if (isUp)
      this.historyPress.noteOther(button);
  }

  private noteHistoryKey(stroke: IKeyStroke): void {
    if (this.declaration.history && !Object.isNull(WebViewHistoryKeys.find(stroke, this.platform)))
      this.historyPress.noteOther(Resources.formatHistoryKey(stroke));
  }

  private askHistory(guest: IWebViewContents, press: string, action: WebViewAction): void {
    void this.historyPress.isForPaneAsync(press).then(isForPane => {
      if (isForPane && this.isBound(guest))
        this.emit(WebViewEventKind.History, { [Resources.actionField]: action });
    });
  }

  private notePointer(input: IWebViewInputEvent): void {
    if (!this.isFullScreenValue || Object.isUndefined(input.globalY))
      return;
    const window = this.readWindowPlace();
    if (Object.isUndefined(window))
      return;
    const isAtTopEdge = input.globalY - window.y < Resources.fullScreenTopEdge;
    if (isAtTopEdge && !this.isAtTopEdge)
      this.input(Resources.inputTopEdgeKind);
    this.isAtTopEdge = isAtTopEdge;
  }

  private noteInput(input: IWebViewInputEvent, isHeld: boolean = false): void {
    const type = input.type;
    this.siteUse.noteTouch(type, this.relayedInputs === 0);
    if (!Resources.pointerMoveTypes.includes(type)) {
      this.inputCount += 1;
      this.noteSessionChange();
    }
    const isPress = Resources.personPressTypes.includes(type);
    if (isPress && !this.isAskRelayed(type))
      this.cancelShortcut();
    if (isPress && this.relayedPresses.length > 0) {
      this.relayedPresses = this.relayedPresses.slice(1);
      return;
    }
    if (isPress && this.uncountedInputs === 0)
      this.dismissal.notePress();
    const isPersonInput = Resources.personInputTypes.includes(type);
    if (isPersonInput && this.relayCopies > 0)
      this.relayCopies -= 1;
    else if (this.relayedInputs === 0 && isPersonInput) {
      const now = this.now();
      this.lastInput = now;
      if (!isHeld)
        this.downloads.notePress();
      if (Object.isUndefined(input.key) || !Resources.nonActivatingKeys.includes(input.key)) {
        this.lastPress = now;
        this.lastNewPress = isHeld ? this.lastNewPress : now;
        if (!isHeld)
          this.countPress(now);
        this.lastPagePress = isHeld ? this.lastPagePress : now;
        this.securityKey.notePress();
        this.pressRelays = this.relays;
        this.pressedLink = null;
        this.networkLink = null;
        this.lastLinkPress = now;
        this.siteUse.notePress(type, isHeld);
      }
    }
    if (isPress && this.uncountedInputs === 0)
      this.input(Resources.inputPressKind);
  }

  public readTitle(guest: IWebViewContents, url: string = guest.getURL()): string {
    const title = guest.getTitle();
    return !Object.isNull(this.file) && this.knowsFile(url) ? this.file.shownTitle(title) : title;
  }

  private readState(guest: IWebViewContents): JsonObject {
    const url = guest.getURL();
    return {
      [Resources.addressField]: this.shownAddress(url),
      [Resources.titleField]: this.readTitle(guest, url),
      [Resources.isLoadingField]: this.isLoading(guest) || this.file?.access.address === SavedPageLocation.pageOf(url) && this.file.hasFailure,
      [Resources.canGoBackField]: guest.canGoBack(),
      [Resources.canGoForwardField]: guest.canGoForward(),
      ...this.isPdfHidden ? { [Resources.isPdfHiddenField]: true } : {},
      ...this.certificates?.isUntrusted(url) === true ? { [Resources.isUntrustedField]: true } : {},
      ...Object.isUndefined(this.loads.shown) ? {} : { [Resources.loadField]: this.loads.shown }
    };
  }

  private isLoading(guest: IWebViewContents): boolean {
    return this.pdfViewer.isWaiting ? guest.isLoadingMainFrame() || this.frameLoads.isLoading(guest.readFrameIds()) : guest.isLoading();
  }

  private async endLoadForPdfAsync(guest: IWebViewContents): Promise<void> {
    if (!this.pdfViewer.isWaiting)
      return;
    await guest.executeJavaScriptInMainFrame(Resources.focusBarrierScript).catch(() => undefined);
    if (!this.isBound(guest) || !this.pdfViewer.isWaiting || this.isLoading(guest))
      return;
    this.reportState();
    this.noteLoadEnd(guest);
  }

  private async admitsPdfAsync(request: IWebViewRequest): Promise<boolean> {
    const guest = this.guest;
    const isDocument = Resources.documentResources.includes(request.resourceType);
    if (Object.isNull(guest) || this.printGuard.isAgents && !(isDocument && this.isControlPending))
      return false;
    if (!isDocument || this.isShown && !this.isControlPending)
      return true;
    const isShown = this.pdfViewer.waitAsync(request.id);
    this.frameLoads.end(request.frame?.frameTreeNodeId);
    void this.endLoadForPdfAsync(guest);
    return await isShown;
  }

  private settlePdfWaits(): void {
    if (this.isControlPending || !this.pdfViewer.isWaiting || !this.isInView && !this.printGuard.isAgents)
      return;
    this.pdfViewer.endWaits(!this.printGuard.isAgents);
    this.reportState();
  }

  private notePdf(): void {
    this.isPdf = true;
    if (this.printGuard.isAgents)
      this.hidePdf();
  }

  private hidePdf(): void {
    this.isPdfHidden = true;
    this.reportState();
  }

  private reportState(): void {
    const guest = this.guest;
    if (this.isCrashed || Object.isNull(guest) || guest.isDestroyed())
      return;
    OpenWebView.forgetStart(guest);
    const details = this.readState(guest);
    const state = JSON.stringify(details);
    if (state === this.state)
      return;
    this.state = state;
    this.isLoadUntold = false;
    this.emit(WebViewEventKind.State, details);
  }

  private static forgetStart(guest: IWebViewContents): void {
    if (guest.readHistoryEntry(-1) === Resources.blankPage && Object.isNull(guest.readHistoryEntry(-2)))
      guest.removeHistoryEntry(-1);
  }

  private crash(): void {
    this.file?.access.end();
    this.boxes.end();
    this.link.end();
    this.releaseWatchedKeys();
    this.favicon.cancel();
    this.isCrashed = true;
    this.smallVideo.reset();
    this.securityKey.end();
    this.askedLoad = null;
    this.downloads.noteCrash();
    this.leaveQuestions();
    this.permissions.noteDevicesEnded();
    this.siteUse.forgetDocument();
    this.refusals.forgetHeld();
    this.quietRefusals.forgetHeld();
    this.menu.clear();
    this.endCommits();
    this.sizeWait.end(null);
    this.setFullScreen(false);
    this.end(WebViewFailureKind.Crashed);
    this.endAttachWaits(WebViewFailureKind.Crashed);
    this.endFind();
    if (Object.isNull(this.replacing))
      this.emit(WebViewEventKind.Crashed);
    this.replacing?.resolve();
    this.replacing = null;
    this.endingPage?.resolve();
  }

  private detach(guest: IWebViewContents): void {
    this.privacyGuard.reset();
    this.printGuard.reset();
    this.formGuard.reset();
    this.frameSessions.reset();
    this.smallVideo.reset();
    this.securityKey.end();
    this.wheelZoom.reset();
    this.resetPause();
    this.frameTyping.reset();
    this.filtering.forgetScripts();
    this.releaseWatchedKeys();
    this.isAttached = false;
    this.isReady = false;
    this.focus.reset();
    this.loads.lose();
    this.end(WebViewFailureKind.Unavailable);
    if (this.isCrashed || guest.isDestroyed())
      return;
    void this.attachAsync(guest).then(async t => {
      if (!this.isBound(guest) || guest.isDestroyed())
        return;
      if (Object.isNull(t)) {
        const prepared = this.privacyGuard.isPrepared ? null : this.privacyGuard.prepareAsync(guest, guest.getURL(), this.enabledDomains.has(Resources.networkDomain));
        this.privacyGuard.noteNavigation(guest);
        await prepared;
      }
      else
        this.loseUnlessEnding(guest, t);
    });
  }

  private loseUnlessEnding(guest: IWebViewContents, failure: string): void {
    if (failure.includes(Resources.targetClosedError))
      this.unbind(guest);
    else
      this.lost();
  }

  private receive(guest: IWebViewContents, method: string, params: unknown, sessionId: string): void {
    const swipe = WebViewHistorySwipe.read(method, params, sessionId);
    if (!Object.isNull(swipe)) {
      this.historySwipe.move(swipe, t => this.frameSessions.keepsSidewaysAsync(guest, swipe, t));
      return;
    }
    if (this.magnify.receive(guest, method, params, sessionId, t => this.frameSessions.findPlaceAsync(guest, t)) || this.historyPress.receive(method, params) || this.securityKey.receive(guest, method, params, sessionId) || this.smallVideo.receive(guest, method, params, sessionId) || this.wheelZoom.receive(guest, method, params, sessionId))
      return;
    this.pause.receive(guest, method, params);
    this.formGuard.receive(guest, method, params, sessionId);
    this.frameSessions.receive(guest, method, params, this.committedUrl ?? guest.getURL(), sessionId);
    if (method === Resources.fileChooserOpenedEvent)
      this.openFileChooser(guest, params, sessionId);
    if (WebViewFileRule.isGiven(method, params))
      return this.noteFilesGiven();
    const refusedDrop = WebViewFileRule.readRefusal(method, params);
    if (!Object.isNull(refusedDrop))
      this.refuse(refusedDrop);
    if (!Object.isNull(refusedDrop) || !String.isNullOrWhitespace(sessionId))
      return;
    const fields = OpenWebView.readObject(params);
    if (Object.isNull(fields))
      return;
    if (this.replacement.receive(guest, method, fields, this.mainFrameId))
      return;
    if (method === Resources.bindingCalledEvent && fields[Resources.nameField] === Resources.linkBinding) {
      const address = fields[Resources.payloadField];
      this.pressedLink = this.hasLinkPress() && Object.isString(address) ? this.check.takesLogins ? WebViewLogins.withoutLogin(address) : address : null;
      return;
    }
    if (method === Resources.navigationRequestEvent && !Object.isNull(this.mainFrameId) && fields[Resources.frameIdField] === this.mainFrameId) {
      const url = fields[Resources.urlField];
      this.local.noteForm(fields[Resources.reasonField] === Resources.formSubmissionPost
        && fields[Resources.dispositionField] === Resources.currentTabDisposition && Object.isString(url) ? url : null);
    }
    const shownFrame = method === Resources.frameNavigatedEvent ? OpenWebView.readMainFrameId(fields) : null;
    if (!Object.isNull(shownFrame)) {
      this.mainFrameId = shownFrame;
      const loader = OpenWebView.readObject(fields[Resources.frameField])?.[Resources.loaderIdField];
      this.focus.noteShown(guest, loader);
      if (Object.isString(loader))
        this.noteCommittedLoader(guest, loader);
    }
    this.noteLoadStart(method, fields);
    const isSent = this.declaration.allowsEvent(method) && !this.privacyGuard.hides(method, this.enabledDomains.has(Resources.networkDomain));
    const shown = isSent && this.declaration.popUps ? this.popUpAddresses.leaveOut(method, fields, this.committedUrl ?? guest.getURL(), this.mainFrameId) : fields;
    const event = isSent && !Object.isNull(shown) ? WebViewEventCut.fit(this.info.module, this.info.id, method, shown, Resources.webViewEventLimit) : null;
    if (!Object.isNull(event))
      this.report(event);
    if (this.startsMainFrame(method, fields)) {
      this.releaseWatchedKeys();
      const loader = fields[Resources.loaderIdField];
      if (Object.isString(loader))
        this.focus.noteLoader(loader);
      this.isRequested = true;
      this.noteLeave();
      this.signalNavigation();
    }
  }

  private relayAccessKey(payload: JsonValue | undefined): void {
    if (this.isClosed || !Object.isString(payload))
      return;
    try {
      const reader = JsonReader.parse(payload);
      const stroke: IKeyStroke = { key: reader.readString(Resources.keyField), code: reader.readString(Resources.codeField), ctrlKey: false, altKey: true, shiftKey: false, metaKey: false };
      if (Object.isNull(this.accessKeyPress) || !OpenWebView.isSameStroke(this.accessKeyPress, stroke) || this.accessKeyPress.code !== stroke.code)
        return;
      this.accessKeyPress = null;
      this.pressShortcut(stroke, () => undefined);
    }
    catch (error) {
      CaughtFailure.expect(error, JsonException);
    }
  }

  private noteCommittedLoader(guest: IWebViewContents, loader: string): void {
    this.loads.noteCommit(loader);
    this.replacement.noteCommit(guest, loader);
  }

  private noteLoadStart(method: string, fields: JsonObject): void {
    const [loader, type] = [fields[Resources.loaderIdField], String(fields[Resources.navigationTypeField])];
    if (method === Resources.loadStartEvent && Object.isString(loader) && !Resources.sameDocumentNavigationTypes.includes(type)
      && (Object.isNull(this.mainFrameId) || fields[Resources.frameIdField] === this.mainFrameId))
      this.loads.noteStart(loader, Resources.reloadNavigationTypes.includes(type));
  }

  private startsMainFrame(method: string, fields: JsonObject): boolean {
    return Resources.navigationStartEvents.includes(method) && !Object.isNull(this.mainFrameId) && fields[Resources.frameIdField] === this.mainFrameId
      && !Resources.sameDocumentNavigationTypes.includes(String(fields[Resources.navigationTypeField]));
  }

  private hearKey(guest: IWebViewContents, event: IPreventableEvent, input: IWebViewInput): void {
    const observed = new ObservedPreventableEvent(event);
    if (Object.isNull(this.noteRelayKeySent) && !this.isAskRelayed(input.type) && this.takesSecond(input)) {
      event.preventDefault();
      return;
    }
    if (Object.isNull(this.noteRelayKeySent) && !this.shortcutWait.isPending)
      this.watchInput(guest, input);
    this.judgeInput(guest, observed, input);
    if (observed.isPrevented || !Resources.everyFrameKeyTypes.includes(input.type))
      return;
    this.menu.noteKey(input, this.isAskRelayed(input.type));
    this.noteLinkInput(input);
    this.noteInput(input, input.isAutoRepeat);
  }

  private isAskRelayed(type: string): boolean {
    return this.relayedInputs > 0 || this.isRelayed(type);
  }

  private isRelayed(type: string): boolean {
    return Resources.personPressTypes.includes(type)
      ? this.relayedPresses.length > 0 || this.uncountedInputs > 0
      : this.relayedInputs > 0 || this.relayCopies > 0;
  }

  private judgeInput(guest: IWebViewContents, event: IPreventableEvent, input: IWebViewInput): void {
    const isDown = Resources.keyDownInputs.includes(input.type);
    if (!isDown && input.type !== Resources.keyUpType)
      return;
    const stroke: IKeyStroke = { key: input.key, code: input.code, ctrlKey: input.control, altKey: input.alt, shiftKey: input.shift, metaKey: input.meta };
    const copy = isDown ? WebViewKeyInput.readCopy(input) : null;
    if (!Object.isNull(copy)) {
      this.noteHistoryKey(stroke);
      this.noteCopySeen(copy);
      return;
    }
    const isComposed = Object.isNull(this.noteRelayKeySent) && this.takeComposed(input, isDown);
    if (isDown)
      this.accessKeyPress = null;
    if (this.isAnswerAwaited || !Object.isNull(this.declinedWait) || this.undeliveredInputs.length > 0) {
      if (isComposed && !this.shortcutWait.isPending && !this.isShortcut(stroke) && Object.isNull(this.declaration.findKey(stroke, this.platform, guest.isLoading()))) {
        this.endDeclinedWait();
        this.deliverHeld();
        return;
      }
      event.preventDefault();
      const held = new WebViewHeldInput(input, Object.isNull(this.noteRelayKeySent) ? HeldInputKind.Typed : HeldInputKind.Relayed, this.noteRelayKeySent);
      if (this.isAnswerAwaited)
        this.heldInputs = [...this.heldInputs, held];
      else
        this.undeliveredInputs = [...this.undeliveredInputs, held];
      return;
    }
    if (!Object.isNull(this.noteRelayKeySent)) {
      if (isDown)
        this.noteHistoryKey(stroke);
      return;
    }
    if (!isDown) {
      this.declinedKey = null;
      if (this.dismissal.takesUp(input))
        event.preventDefault();
      return;
    }
    if (input.isAutoRepeat && !Object.isNull(this.declinedKey) && OpenWebView.isSameStroke(this.declinedKey, stroke))
      return;
    if (!this.isFullScreenValue && this.dismissal.takesDown(input)) {
      event.preventDefault();
      return;
    }
    const name = this.declaration.findKey(stroke, this.platform, guest.isLoading());
    const history = this.declaration.history && Object.isNull(name) ? WebViewHistoryKeys.find(stroke, this.platform) : null;
    if (!Object.isNull(history)) {
      if (!input.isAutoRepeat)
        this.askHistory(guest, Resources.formatHistoryKey(stroke), history);
      return;
    }
    if (Object.isNull(name) && !this.isShortcut(stroke)) {
      this.accessKeyPress = this.platform !== Resources.macPlatform && stroke.altKey && !stroke.ctrlKey && !stroke.shiftKey && !stroke.metaKey
        && Resources.accessKeyCodePattern.test(stroke.code) ? stroke : null;
      if (!Object.isNull(this.accessKeyPress))
        void this.takeAccessKeyAsync(guest);
      return this.judgeZoomKey(event, stroke);
    }
    event.preventDefault();
    if (input.isAutoRepeat)
      return;
    if (Object.isNull(name))
      this.forward(stroke, input);
    else
      this.emit(WebViewEventKind.Key, { [Resources.nameField]: name });
  }

  private watchInput(guest: IWebViewContents, input: IWebViewInput): void {
    const isDown = Resources.keyDownInputs.includes(input.type);
    if (!isDown && input.type !== Resources.keyUpType)
      return;
    const stroke: IKeyStroke = { key: input.key, code: input.code, ctrlKey: input.control, altKey: input.alt, shiftKey: input.shift, metaKey: input.meta };
    if (!isDown) {
      for (const held of [...this.watchedDown.values()].filter(t => t.key.keys.some(u => u.key.matches(stroke))))
        this.releaseWatched(held);
      return;
    }
    const watched = this.declaration.findWatchedKey(stroke, this.platform);
    if (!Object.isNull(watched) && !this.watchedDown.has(watched.name))
      this.pressWatched(new HeldWatchedKey(watched, guest));
  }

  private pressWatched(held: HeldWatchedKey): void {
    this.watchedDown.set(held.key.name, held);
    const typing = held.guest.isEditableFocusedAsync().catch(() => true);
    this.watching = this.watching.then(() => typing).then(isTyping => {
      held.isTold = !isTyping;
      if (held.isTold)
        this.emit(WebViewEventKind.WatchedKey, { [Resources.nameField]: held.key.name, [Resources.isDownField]: true });
    }).catch(() => undefined);
  }

  private releaseWatched(held: HeldWatchedKey): void {
    this.watchedDown.delete(held.key.name);
    this.watching = this.watching.then(() => {
      if (held.isTold)
        this.emit(WebViewEventKind.WatchedKey, { [Resources.nameField]: held.key.name, [Resources.isDownField]: false });
    }).catch(() => undefined);
  }

  private cancelShortcut(): void {
    if (this.shortcutWait.isPending)
      this.heldInputs = this.heldInputs.filter(t => t.kind === HeldInputKind.Relayed);
    this.shortcutWait.cancel();
  }

  private takesSecond(input: IWebViewInput): boolean {
    return this.shortcutWait.takes(input, stroke => this.pressShortcut(stroke, () => undefined, true));
  }

  private releaseWatchedKeys(): void {
    this.cancelShortcut();
    for (const held of [...this.watchedDown.values()])
      this.releaseWatched(held);
  }

  private releaseWatchedKeysOf(guest: IWebViewContents): void {
    for (const held of [...this.watchedDown.values()].filter(t => t.guest === guest))
      this.releaseWatched(held);
  }

  private forward(stroke: IKeyStroke, input: IWebViewInput): void {
    this.isAnswerAwaited = true;
    const shortcut = this.isShortcut(stroke);
    if (Object.isString(shortcut))
      this.shortcutWait.start(input);
    this.pressShortcut(stroke, (hasRun, waiting) => {
      const cancelled = Object.isString(shortcut) && !this.shortcutWait.isPending;
      this.shortcutWait.answer(input, waiting === true && Object.isString(shortcut) ? shortcut : undefined);
      this.takeAnswer(input, hasRun || cancelled);
    });
  }

  private takeAnswer(input: IWebViewInput, hasRun: boolean): void {
    this.isAnswerAwaited = false;
    const declined = hasRun ? [] : [new WebViewHeldInput(input, HeldInputKind.Declined)];
    this.undeliveredInputs = [...this.undeliveredInputs, ...declined, ...this.heldInputs];
    this.heldInputs = [];
    this.deliverHeld();
  }

  private deliverHeld(): void {
    const guest = this.guest;
    if (Object.isNull(guest) || !this.isPageReady || !Object.isNull(this.declinedWait))
      return;
    const held = this.undeliveredInputs;
    this.undeliveredInputs = [];
    for (const [index, heldInput] of held.entries()) {
      if (heldInput.kind === HeldInputKind.Typed && this.takesSecond(heldInput.input))
        continue;
      if (heldInput.kind !== HeldInputKind.Declined) {
        this.send(guest, heldInput.input, heldInput.noteSent);
        continue;
      }
      this.replay(guest, heldInput.input);
      if (!Object.isNull(this.declinedWait)) {
        this.undeliveredInputs = [...held.slice(index + 1), ...this.undeliveredInputs];
        break;
      }
    }
    this.noteKeysDelivered();
  }

  private waitForDeclined(): void {
    const wait = new AbortController();
    this.declinedWait = wait;
    this.waitAsync(Resources.webViewDeclinedKeyTimeout, wait.signal).then(() => {
      this.endDeclinedWait();
      this.deliverHeld();
    }, () => undefined);
  }

  private takeComposed(input: IWebViewInput, isDown: boolean): boolean {
    const isDead = input.key === Resources.deadKey;
    const isComposed = isDead || input.key === Resources.composedKey || input.isComposing === true;
    if (!isDown || Resources.nonActivatingKeys.includes(input.key))
      return isComposed;
    const follows = this.followsDeadKey;
    this.followsDeadKey = isDead;
    return isComposed || follows;
  }

  private noteCopySeen(copy: IWebViewKeyEvent["modifiers"]): void {
    this.untoldCopies.set(copy, Math.max(0, this.countUntold(copy) - 1));
    const wait = this.declinedWait;
    if (Object.isNull(wait) || copy !== this.declinedCopy || this.isCopyDoubtful)
      return;
    setImmediate(() => {
      if (this.declinedWait !== wait)
        return;
      this.endDeclinedWait();
      this.deliverHeld();
    });
  }

  private countUntold(copy: IWebViewKeyEvent["modifiers"]): number {
    return this.untoldCopies.get(copy) ?? 0;
  }

  private endDeclinedWait(): void {
    this.declinedWait?.abort();
    this.declinedWait = null;
  }

  private forgetDeclined(): void {
    this.endDeclinedWait();
    this.untoldCopies.clear();
    this.declinedKey = null;
    this.followsDeadKey = false;
  }

  private replay(guest: IWebViewContents, input: IWebViewInput): void {
    this.declinedKey = { key: input.key, code: String.empty, ctrlKey: input.control, altKey: input.alt, shiftKey: input.shift, metaKey: input.meta };
    const unused = Resources.declinedCopies.find(t => this.countUntold(t) === 0);
    this.isCopyDoubtful = Object.isUndefined(unused);
    this.declinedCopy = unused ?? Resources.firstDeclinedCopy;
    this.untoldCopies.set(this.declinedCopy, this.countUntold(this.declinedCopy) + 1);
    this.waitForDeclined();
    for (const event of WebViewKeyInput.fromInput(input, this.platform, this.declinedCopy))
      guest.sendInputEvent(event);
  }

  private send(guest: IWebViewContents, input: IWebViewInput, noteSent: (() => void) | null): void {
    const events = WebViewKeyInput.fromInput(input, this.platform, Object.isNull(noteSent) ? [] : Resources.relayedCopy);
    if (!Object.isNull(noteSent)) {
      this.noteRelay();
      OpenWebView.expectKeys(guest);
      this.relayCopies += events.filter(t => Resources.personInputTypes.includes(t.type)).length;
      this.sendRelayKeys(guest, events, noteSent);
      return;
    }
    for (const event of events)
      guest.sendInputEvent(event);
  }

  private sendRelayKeys(guest: IWebViewContents, events: readonly IWebViewKeyEvent[], noteSent: () => void): void {
    this.noteRelayKeySent = noteSent;
    try {
      for (const event of events)
        guest.sendInputEvent(event);
    }
    finally {
      this.noteRelayKeySent = null;
    }
    if (![...this.heldInputs, ...this.undeliveredInputs].some(t => t.noteSent === noteSent))
      noteSent();
  }

  private emitRefusedNavigation(url: string, isRedirect: boolean, isFromPress: boolean, isUnreachable: boolean = false, reach: WebViewReach = WebViewReach.Refused): void {
    this.emit(WebViewEventKind.NavigationRefused, {
      [Resources.addressField]: url, [Resources.originField]: OpenWebView.originOf(url), [Resources.isRedirectField]: isRedirect, [Resources.fromPressField]: isFromPress,
      ...isUnreachable ? { [Resources.isUnreachableField]: true } : {},
      ...isUnreachable && reach === WebViewReach.Proxied ? { [Resources.isProxiedField]: true } : {},
      ...isUnreachable && reach === WebViewReach.NetworkSiteRequired ? { [Resources.isOnNetworkField]: true } : {},
      ...this.check.usesPort(url) ? { [Resources.isAppPortField]: true } : {}
    });
  }

  private reportRefusal(request: string, origin: string): void {
    this.emit(WebViewEventKind.RequestRefused, { [Resources.requestField]: request, [Resources.originField]: origin });
    if (request === Resources.boxRequest)
      this.tellConsole(Resources.boxRefusedScript);
  }

  private refuseAsked(reason: string, asked: readonly WebViewPermission[], request: IWebViewPermissionRequest): void {
    if (reason === Resources.permissionRequest)
      void this.refusePermissionAsync(asked.join(Resources.listSeparator), request);
    else
      this.refuse(reason);
  }

  private refuseQuietly(name: string): void {
    if (!this.isClosed)
      this.quietRefusals.note(name, String.empty, this.pressCount + this.navigationCount);
  }

  private tellConsole(script: string): void {
    void this.guest?.executeJavaScriptInNamedWorld(Resources.permissionWorld, script).catch(() => undefined);
  }

  private emit(kind: WebViewEventKind, details: JsonObject = {}): void {
    if (!this.isClosed)
      this.report(new WebViewEvent(this.info.module, this.info.id, kind, details));
  }

  private static afterRendererAsync(guest: IWebViewContents, sent: Promise<unknown>): Promise<unknown> {
    return sent.finally(() => guest.executeJavaScriptInMainFrame(Resources.focusBarrierScript).catch(() => undefined));
  }

  private async takeAccessKeyAsync(guest: IWebViewContents): Promise<void> {
    const tree = OpenWebView.readObject(await guest.debugger.sendCommand(Resources.getFrameTreeMethod, {}).catch(() => null));
    for (const frameId of OpenWebView.readFrameIds(tree?.[Resources.frameTreeField]))
      void OpenWebView.takeFrameAccessKeyAsync(guest, frameId).then(payload => this.relayAccessKey(payload));
  }

  private static readFrameIds(value: JsonValue | undefined): string[] {
    const node = OpenWebView.readObject(value);
    const id = OpenWebView.readObject(node?.[Resources.frameField])?.[Resources.idField];
    const children = node?.[Resources.childFramesField];
    return [...Object.isString(id) ? [id] : [], ...Array.isArray(children) ? children.flatMap(t => OpenWebView.readFrameIds(t)) : []];
  }

  private static takeFrameAccessKeyAsync(guest: IWebViewContents, frameId: string): Promise<JsonValue | undefined> {
    return guest.debugger.sendCommand(Resources.createIsolatedWorldMethod, { [Resources.frameIdField]: frameId, [Resources.worldNameField]: Resources.accessKeyWorld })
      .then(world => guest.debugger.sendCommand(Resources.evaluateMethod, {
        [Resources.contextIdField]: OpenWebView.readObject(world)?.[Resources.executionContextIdField],
        [Resources.expressionField]: Resources.takeAccessKeyExpression,
        [Resources.awaitPromiseField]: true,
        [Resources.returnByValueField]: true
      }))
      .then(evaluated => OpenWebView.readObject(OpenWebView.readObject(evaluated)?.[Resources.resultField])?.[Resources.valueField], () => undefined);
  }

  private async typeAsync(guest: IWebViewContents, method: string, params: JsonObject, noteSent: () => void): Promise<unknown> {
    if (method === Resources.insertTextMethod) {
      noteSent();
      await guest.insertText(WebViewKeyInput.readTyped(params));
      return {};
    }
    const events = WebViewKeyInput.readPressed(params);
    OpenWebView.expectKeys(guest);
    this.sendRelayKeys(guest, events, noteSent);
    if (this.focus.isHeld && WebViewKeyInput.endsStroke(events))
      await this.untilKeysHandledAsync(guest);
    return {};
  }

  private async untilKeysHandledAsync(guest: IWebViewContents): Promise<void> {
    const navigated = Promise.withResolvers<void>();
    this.navigationWaits.add(navigated.resolve);
    const handled = OpenWebView.afterRendererAsync(guest, guest.debugger.sendCommand(Resources.dispatchKeyEventMethod, Resources.silentKey)).catch(() => undefined);
    await Promise.race([handled, navigated.promise]);
    this.navigationWaits.delete(navigated.resolve);
  }

  private static isSameStroke(relayed: IKeyStroke, pressed: IKeyStroke): boolean {
    return relayed.key === pressed.key && (relayed.code === String.empty || relayed.code === pressed.code)
      && relayed.ctrlKey === pressed.ctrlKey && relayed.altKey === pressed.altKey && relayed.shiftKey === pressed.shiftKey && relayed.metaKey === pressed.metaKey;
  }

  private pastesSelection(method: string, params: JsonObject): boolean {
    return this.platform === Resources.linuxPlatform && method === Resources.dispatchMouseEventMethod && params[Resources.buttonField] === Resources.middleMouseButton;
  }

  private countPresses(method: string, params: JsonObject): number {
    const points = params[Resources.touchPointsField];
    const held = this.touchPoints;
    const ids = Array.isArray(points) ? points.map(t => OpenWebView.readTouchPointId(t, method)) : [];
    if (method === Resources.dispatchTouchEventMethod)
      this.touchPoints = ids;
    if (!Resources.relayedPressTypes.has(method) || Resources.relayedPressTypes.get(method) !== params[Resources.typeField])
      return 0;
    return ids.length === 0 ? 1 : ids.filter(t => !held.includes(t)).length;
  }

  private static readStroke(params: JsonObject): IKeyStroke {
    const modifiers = Number.isSafeInteger(params[Resources.modifiersField]) ? Number(params[Resources.modifiersField]) : 0;
    return {
      key: Object.isString(params[Resources.keyField]) ? String(params[Resources.keyField]) : String.empty,
      code: Object.isString(params[Resources.codeField]) ? String(params[Resources.codeField]) : String.empty,
      altKey: (modifiers & Resources.altModifier) !== 0,
      ctrlKey: (modifiers & Resources.ctrlModifier) !== 0,
      metaKey: (modifiers & Resources.metaModifier) !== 0,
      shiftKey: (modifiers & Resources.shiftModifier) !== 0
    };
  }

  private static answer(call: number, reply: unknown): WebViewAnswered {
    const value = OpenWebView.readObject(reply);
    if (Object.isNull(value))
      return new WebViewAnswered(call, null, new WebViewFailure(WebViewFailureKind.Protocol, Resources.webViewServerErrorCode, Resources.webViewReplyNotObject));
    return Buffer.byteLength(JSON.stringify(value)) > Resources.webViewReplyLimit ? OpenWebView.fail(call, WebViewFailureKind.TooLarge) : new WebViewAnswered(call, value);
  }

  private static readTouchPointId(point: unknown, method: string): unknown {
    const id = OpenWebView.readObject(point)?.[Resources.touchPointIdField];
    return Number.isSafeInteger(id) ? id : Symbol(method);
  }

  private static readFrameTreeId(reply: unknown): string | null {
    const tree = OpenWebView.readObject(OpenWebView.readObject(reply)?.[Resources.frameTreeField]);
    return OpenWebView.readId(OpenWebView.readObject(tree?.[Resources.frameField]));
  }

  private static readMainFrameId(fields: JsonObject): string | null {
    const frame = OpenWebView.readObject(fields[Resources.frameField]);
    return Object.isUndefined(frame?.[Resources.parentIdField]) ? OpenWebView.readId(frame) : null;
  }

  private static readId(frame: JsonObject | null): string | null {
    const id = frame?.[Resources.idField];
    return Object.isString(id) ? id : null;
  }

  private static readObject(value: unknown): JsonObject | null {
    try {
      return JsonReader.fromValue(value).toJson();
    }
    catch (error) {
      CaughtFailure.expect(error, JsonException);
      return null;
    }
  }

  private static fail(call: number, kind: WebViewFailureKind, message: string | null = null): WebViewAnswered {
    return new WebViewAnswered(call, null, new WebViewFailure(kind, null, message));
  }

  private static found(matches: number, active: number): JsonObject {
    const count = Math.max(matches, 0);
    return { [Resources.matchesField]: count, [Resources.activeField]: Math.min(Math.max(active, 0), count) };
  }

  private static timedOut(): JsonObject {
    return { [Resources.isTimedOutField]: true };
  }

  private static ended(): JsonObject {
    return { [Resources.isEndedField]: true };
  }

  private static isSourceDocument(url: string): boolean {
    const parsed = URL.parse(url);
    return parsed?.protocol === Resources.aboutScheme && parsed.pathname === Resources.sourceDocumentPath;
  }

  private static originOf(url: string): string {
    return URL.parse(url)?.origin ?? Resources.nullOrigin;
  }

  private static sendEscape(guest: IWebViewContents): void {
    guest.sendInputEvent({ type: Resources.keyDownType, keyCode: Resources.escapeKey, modifiers: [] });
  }

  private static started(load: number | null = null): JsonObject {
    return new WebViewNavigation(WebViewNavigationKind.Started, null, false, false, load).toJson();
  }

  private static withoutLoad(answer: JsonObject | null): JsonObject | null {
    return Object.isUndefined(answer?.[Resources.loadField]) ? answer : OpenWebView.started();
  }

  private static noHistory(): JsonObject {
    return new WebViewNavigation(WebViewNavigationKind.NoHistory).toJson();
  }
}
