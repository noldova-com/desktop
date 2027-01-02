/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DOCUMENT } from "@angular/common";
import { ApplicationRef, DestroyRef, ErrorHandler, Injectable, Injector, type Signal, type Type, type WritableSignal, computed, effect, inject, signal, untracked } from "@angular/core";

import { nameof } from "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import {
  WebViewAction, WebViewContextMenu, WebViewDownload, type WebViewDownloadRules, type WebViewDownloads, WebViewEvent, WebViewEventKind, WebViewHistoryKeys, type WebViewHistoryRules,
  type WebViewNavigation, type WebViewPane, WebViewPermissionAnswer, WebViewSleepAnswer, WebViewToolsDock
} from "@noldova/desktop.protocol";

import { PageBoxKind } from "../enums/page-box-kind.js";
import { PageBoxOutcome } from "../enums/page-box-outcome.js";
import { WebViewInputKind } from "../enums/web-view-input-kind.js";
import { WebViewClosedException } from "../exceptions/web-view-closed.exception.js";
import { WebViewNotOpenedException } from "../exceptions/web-view-not-opened.exception.js";
import type { IBrowserFile } from "../interfaces/i-browser-file.js";
import type { IWebViewDismissed } from "../interfaces/i-web-view-dismissed.js";
import type { IWebViewFound } from "../interfaces/i-web-view-found.js";
import type { IWebViewLink } from "../interfaces/i-web-view-link.js";
import type { IWebViewPoint } from "../interfaces/i-web-view-point.js";
import type { IWebViewGuest } from "../interfaces/i-web-view-guest.js";
import type { IWebViewInput } from "../interfaces/i-web-view-input.js";
import type { IWebViewLayer } from "../interfaces/i-web-view-layer.js";
import { KeyringNoticeComponent } from "../components/keyring-notice/keyring-notice.component.js";
import { PageBoxComponent } from "../components/page-box/page-box.component.js";
import { SitesNoticeComponent } from "../components/sites-notice/sites-notice.component.js";
import { SwipeArrowComponent } from "../components/swipe-arrow/swipe-arrow.component.js";
import { EditTarget } from "../models/edit-target.js";
import { FullScreenPage } from "../models/full-screen-page.js";
import type { Layout } from "../models/layout/layout.js";
import type { Tab } from "../models/layout/tab.js";
import type { PageBox } from "../models/page-box.js";
import { PageBoxAnswer } from "../models/page-box-answer.js";
import { ProductName } from "../models/product-name.js";
import { ShownPageBox } from "../models/shown-page-box.js";
import { DockedTools } from "../models/docked-tools.js";
import { WebViewHandle } from "../models/web-view-handle.js";
import { WebViewLayer } from "../models/web-view-layer.js";
import type { WebViewPageCheck } from "../models/web-view-page-check.js";
import { AutomaticFocusService } from "./automatic-focus.service.js";
import { CommandService } from "./command.service.js";
import { DeveloperToolsLookService } from "./developer-tools-look.service.js";
import { LayerPressService } from "./layer-press.service.js";
import { LayoutService } from "./layout.service.js";
import { LiveViewService } from "./live-view.service.js";
import { MenuBarService } from "./menu-bar.service.js";
import { OpenPanesService } from "./open-panes.service.js";
import { PageMenuService } from "./page-menu.service.js";
import { PaneKeysService } from "./pane-keys.service.js";
import { PersonPressService } from "./person-press.service.js";
import { PageCoverService } from "./page-cover.service.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";
import { TabDragService } from "./tab-drag.service.js";
import { TabFocusService } from "./tab-focus.service.js";
import { ToolbarDragService } from "./toolbar-drag.service.js";
import { WebViewGuestLogins } from "./web-view-guest-logins.js";
import { Resources } from "../../resources.js";

@Injectable({ providedIn: "root" })
export class WebViewService {
  private static readonly KEYRING_TEXTS: ReadonlyMap<WebViewInputKind, (product: string) => string> = new Map([
    [WebViewInputKind.KeyringLocked, Resources.formatKeyringLocked], [WebViewInputKind.KeyringMissing, Resources.formatKeyringMissing],
    [WebViewInputKind.SignInsUnread, Resources.formatSignInsUnread], [WebViewInputKind.KeychainRefused, Resources.formatKeychainRefused]
  ]);

  private readonly bridge: PreloadBridgeService = inject(PreloadBridgeService);
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly liveViews: LiveViewService = inject(LiveViewService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly document: Document = inject(DOCUMENT);
  private readonly application: ApplicationRef = inject(ApplicationRef);
  private readonly handles: Map<string, WebViewHandle> = new Map();
  private readonly downloadListeners: Map<string, Set<(download: WebViewDownload) => void>> = new Map();
  private readonly automaticFocus: AutomaticFocusService = inject(AutomaticFocusService);
  private readonly tabFocus: TabFocusService = inject(TabFocusService);
  private readonly presses: PersonPressService = inject(PersonPressService);
  private readonly paneKeys: PaneKeysService = inject(PaneKeysService);
  private readonly pageMenus: PageMenuService = inject(PageMenuService);
  private readonly panes: OpenPanesService = inject(OpenPanesService);
  private readonly pageCover: PageCoverService = inject(PageCoverService);
  private readonly toolsLook: DeveloperToolsLookService = inject(DeveloperToolsLookService);
  private readonly leaving: Set<string> = new Set();
  private readonly passes: LayerPressService = inject(LayerPressService);
  private readonly pressing: Map<number, WebViewHandle> = new Map();
  private shownTabs: ReadonlySet<string> = new Set();
  private isDragging: boolean = false;
  private readonly passed: Set<number> = new Set<number>();
  private isResizing: boolean = false;
  private lastEntered: EventTarget | null = null;
  private readonly fullScreenPageValue: WritableSignal<FullScreenPage | null> = signal(null);

  public readonly fullScreenPage: Signal<FullScreenPage | null> = this.fullScreenPageValue.asReadonly();

  public constructor() {
    const commands = inject(CommandService);
    const tabDrag = inject(TabDragService);
    const toolbarDrag = inject(ToolbarDragService);
    const destroyRef = inject(DestroyRef);
    destroyRef.onDestroy(this.bridge.onWebViewEvent(t => this.receive(t)));
    const menuBar = inject(MenuBarService);
    destroyRef.onDestroy(this.bridge.onWebViewShortcut((t, isInPopUp) => {
      if (!Object.isNull(commands.shortcutHint()))
        return commands.completeShortcut(t, isInPopUp);
      if (isInPopUp && commands.findWindowCommand(t) === Resources.closeTabCommand)
        return true;
      if (!commands.dispatch(t, true))
        return menuBar.openByKey(t);
      return Object.isNull(commands.shortcutHint()) ? true : "waiting";
    }, () => commands.cancelShortcut()));
    destroyRef.onDestroy(this.layout.onChange((from, to) => this.keep(t => WebViewService.moves(t.tab, from, to) && !this.liveViews.isMoving(t.tab))));
    destroyRef.onDestroy(this.liveViews.onLeave(tab => this.keep(t => t.tab.key === tab.key)));
    destroyRef.onDestroy(this.liveViews.onEnter((tab, element) => this.expect(tab, element)));
    destroyRef.onDestroy(this.bridge.onWebViewInput(t => this.receiveInput(t)));
    destroyRef.onDestroy(this.bridge.onHistoryPress(t => {
      this.goInHistory(this.document.elementFromPoint(t.x * window.innerWidth, t.y * window.innerHeight), t.action);
    }));
    const root = this.document.documentElement;
    const releaseHistory = (event: MouseEvent): void => this.releaseHistory(event);
    const pressHistory = (event: KeyboardEvent): void => this.pressHistory(event);
    root.addEventListener(Resources.mouseUpEvent, releaseHistory);
    root.addEventListener(Resources.keyDownEvent, pressHistory);
    const start = (event: MouseEvent): void => {
      this.pressing.delete(event.button);
      if (event.isTrusted && this.passes.take(event))
        this.passed.add(event.button);
      else
        this.passed.delete(event.button);
    };
    const drag = (event: MouseEvent): void => this.drag(event);
    const release = (event: MouseEvent): void => this.release(event);
    this.document.addEventListener(Resources.mouseDownEvent, start, true);
    this.document.addEventListener(Resources.mouseUpEvent, release, true);
    this.document.addEventListener(Resources.mouseMoveEvent, drag, true);
    const hold = (event: PointerEvent): void => this.keepResizing(event.button === Resources.primaryButton && event.target instanceof Element && !Object.isNull(event.target.closest(Resources.sashSelector)));
    const letGo = (): void => this.keepResizing(false);
    this.document.addEventListener(Resources.pointerDownEvent, hold, true);
    for (const type of Resources.pointerEndEvents)
      this.document.addEventListener(type, letGo, true);
    const change = (): void => {
      this.applyFullScreen();
      this.keepCovering();
      for (const handle of this.handles.values())
        this.resizeHeld(handle);
    };
    this.document.addEventListener(Resources.fullScreenChangeEvent, change);
    const follow = (event: FocusEvent): void => {
      if ([...this.handles.values()].some(t => t.guest === event.target && WebViewService.isLate(t)))
        return;
      this.lastEntered = event.target;
      this.followMovedFocus(event.target);
      this.followPersonFocus(event.target);
    };
    this.document.addEventListener(Resources.focusInEvent, follow, true);
    const { defaultView } = this.document;
    const tell = (): void => this.tellFocus();
    defaultView?.addEventListener(Resources.windowBlurEvent, tell);
    destroyRef.onDestroy(() => {
      this.document.removeEventListener(Resources.mouseDownEvent, start, true);
      this.document.removeEventListener(Resources.mouseUpEvent, release, true);
      this.document.removeEventListener(Resources.mouseMoveEvent, drag, true);
      this.document.removeEventListener(Resources.pointerDownEvent, hold, true);
      for (const type of Resources.pointerEndEvents)
        this.document.removeEventListener(type, letGo, true);
      this.document.removeEventListener(Resources.fullScreenChangeEvent, change);
      root.removeEventListener(Resources.mouseUpEvent, releaseHistory);
      root.removeEventListener(Resources.keyDownEvent, pressHistory);
      this.document.removeEventListener(Resources.focusInEvent, follow, true);
      defaultView?.removeEventListener(Resources.windowBlurEvent, tell);
    });
    effect(() => {
      const keys = commands.shortcuts().viewKeys;
      untracked(() => this.bridge.setWebViewShortcuts(keys));
    });
    effect(() => {
      const layout = this.layout.layout();
      const shown = this.liveViews.shownTabs();
      untracked(() => this.follow(layout, shown));
    });
    const panes = computed(() => this.layout.isLoaded() ? WebViewService.panesOf(this.layout.layout()) : null);
    const paneKeys = computed(() => JSON.stringify(panes()));
    effect(() => {
      paneKeys();
      const kept = untracked(panes);
      if (!Object.isNull(kept))
        this.bridge.keepWebViewPanes(kept);
    });
    effect(() => {
      const isDragging = !Object.isNull(tabDrag.dragging()) || !Object.isNull(toolbarDrag.dragging());
      untracked(() => this.passThrough(isDragging));
    });
    destroyRef.onDestroy(() => {
      for (const handle of [...this.handles.values()])
        this.withdraw(handle);
    });
  }

  public async openAsync(moduleId: string, pane: WebViewPane, tab: Tab, profileKey: string, name: string | null, downloads: WebViewDownloadRules, history: WebViewHistoryRules,
    injector: Injector, allowsDeveloperTools: boolean = false): Promise<WebViewHandle> {
    if (!this.layout.layout().isOpen(tab))
      throw new WebViewNotOpenedException();
    if (allowsDeveloperTools)
      this.toolsLook.start();
    const rules = this.liveViews.shownTabs().has(tab.key) ? history : history.withoutStartAddress();
    const opened = await this.bridge.openWebViewAsync(moduleId, pane, profileKey, name, downloads, rules, allowsDeveloperTools);
    if (Object.isNull(opened))
      throw new WebViewNotOpenedException();
    const handle = new WebViewHandle(opened.view, tab, injector, this, this.createFrame(), this.createGuest(opened.partition, opened.view.id),
      opened.history);
    handle.guest.style.setProperty(Resources.anchorNameProperty, handle.anchorName);
    handle.frame.append(handle.guest);
    handle.guest.addEventListener(Resources.webViewAttachEvent, () => this.attach(handle));
    WebViewGuestLogins.hide(handle.guest);
    WebViewService.showFromFirstPage(handle.guest);
    this.focusForPerson(handle);
    handle.guest.addEventListener(Resources.focusInEvent, event => this.noteFocus(handle, event));
    handle.guest.addEventListener(Resources.mouseDownEvent, event => this.press(handle, event));
    this.handles.set(handle.id, handle);
    this.paneKeys.add(handle.id, handle.moduleId, opened.keys);
    this.select(handle);
    this.applyVisibility(handle);
    this.applyPointerEvents(handle);
    if (!this.layout.layout().isOpen(tab)) {
      this.close(handle);
      throw new WebViewNotOpenedException();
    }
    return handle;
  }

  public onDownload(moduleId: string, listener: (download: WebViewDownload) => void): () => void {
    const listeners = this.downloadListeners.get(moduleId) ?? new Set();
    this.downloadListeners.set(moduleId, listeners);
    const added = (download: WebViewDownload): void => listener(download);
    listeners.add(added);
    return () => {
      listeners.delete(added);
    };
  }

  public mount(handle: WebViewHandle, host: HTMLElement): void {
    if (handle.frame.parentElement === host)
      return;
    host.append(handle.frame);
    handle.dockedTools?.mount();
    handle.pageWait.start();
    this.offerFocus(handle);
  }

  public show(handle: WebViewHandle): void {
    for (const other of this.othersOfPane(handle))
      other.isWanted = false;
    handle.isWanted = true;
    this.applyPane(handle);
  }

  public hide(handle: WebViewHandle): void {
    handle.isWanted = false;
    this.applyPane(handle);
  }

  public async openLayerAsync<T>(handle: WebViewHandle, load: () => Promise<Type<T>>): Promise<IWebViewLayer<T>> {
    const component = await load();
    handle.layer?.close();
    if (handle.isClosed)
      throw new WebViewClosedException();
    const layer: WebViewLayer<T> = new WebViewLayer(handle, component, this.application, () => {
      handle.layer = null;
    });
    handle.layer = layer;
    return layer;
  }

  public async setDownloadsAsync(handle: WebViewHandle, choice: WebViewDownloads): Promise<void> {
    const isSet = !handle.isClosed && await this.bridge.setWebViewDownloadsAsync(handle.moduleId, handle.id, choice);
    WebViewService.require(isSet ? handle : null);
  }

  public async answerPermissionAsync(handle: WebViewHandle, question: string, answer: WebViewPermissionAnswer): Promise<boolean> {
    if (!handle.isClosed && (answer === WebViewPermissionAnswer.AllowOnce || answer === WebViewPermissionAnswer.Allow))
      handle.guest.focus({ preventScroll: true });
    return !handle.isClosed && await this.bridge.answerWebViewPermissionAsync(handle.moduleId, handle.id, question, answer);
  }

  public async answerAppLinkAsync(handle: WebViewHandle, question: string, isOpened: boolean): Promise<boolean> {
    return !handle.isClosed && await this.bridge.answerWebViewAppLinkAsync(handle.moduleId, handle.id, question, isOpened);
  }

  public async setMutedAsync(handle: WebViewHandle, isMuted: boolean): Promise<boolean> {
    return !handle.isClosed && await this.bridge.muteWebViewAsync(handle.moduleId, handle.id, isMuted);
  }

  public async openUntrustedAsync(handle: WebViewHandle, question: string): Promise<boolean> {
    return !handle.isClosed && await this.bridge.openUntrustedWebViewAsync(handle.moduleId, handle.id, question);
  }

  public async answerSignInAsync(handle: WebViewHandle, question: string, name: string | null, password: string | null): Promise<boolean> {
    return !handle.isClosed && await this.bridge.answerWebViewSignInAsync(handle.moduleId, handle.id, question, name, password);
  }

  public async answerSecurityKeyAsync(handle: WebViewHandle, request: string, account: string | null): Promise<boolean> {
    return !handle.isClosed && await this.bridge.answerWebViewSecurityKeyAsync(handle.moduleId, handle.id, request, account);
  }

  public async navigateAsync(handle: WebViewHandle, url: string, isOpening: boolean, countsAsPress: boolean, keepsAsking: boolean, opensLocal: boolean,
    pageOrigin?: string | null, form?: string, isTyped: boolean = false, linkPress?: string): Promise<WebViewNavigation> {
    return WebViewService.require(handle.isClosed ? null : await this.bridge.navigateWebViewAsync(handle.moduleId, handle.id, url, isOpening, countsAsPress, keepsAsking, opensLocal, pageOrigin, form, isTyped, linkPress));
  }

  public async chooseBrowserFileAsync(handle: WebViewHandle): Promise<IBrowserFile | null> {
    return handle.isClosed ? null : this.bridge.chooseBrowserFileAsync(handle.moduleId, handle.id);
  }

  public async actAsync(handle: WebViewHandle, action: WebViewAction): Promise<WebViewNavigation> {
    return WebViewService.require(handle.isClosed ? null : await this.bridge.actOnWebViewAsync(handle.moduleId, handle.id, action));
  }

  public async zoomAsync(handle: WebViewHandle, change: string | number | JsonObject | null): Promise<number> {
    return WebViewService.require(handle.isClosed ? null : await this.bridge.zoomWebViewAsync(handle.moduleId, handle.id, change));
  }

  public async findAsync(handle: WebViewHandle, request: string | JsonObject): Promise<IWebViewFound> {
    return WebViewService.require(handle.isClosed ? null : await this.bridge.findInWebViewAsync(handle.moduleId, handle.id, request));
  }

  public endFind(handle: WebViewHandle): void {
    if (handle.isClosed)
      return;
    const request = { [Resources.webViewTextField]: String.empty, [Resources.webViewMatchCaseField]: false };
    void this.bridge.findInWebViewAsync(handle.moduleId, handle.id, request).catch((error: unknown) => this.errors.handleError(error));
  }

  public async openDeveloperToolsAsync(handle: WebViewHandle, dock?: WebViewToolsDock): Promise<boolean> {
    return !handle.isClosed && await this.bridge.openDeveloperToolsAsync(handle.moduleId, handle.id, dock);
  }

  public async closeDeveloperToolsAsync(handle: WebViewHandle): Promise<void> {
    if (!handle.isClosed)
      await this.bridge.closeDeveloperToolsAsync(handle.moduleId, handle.id);
  }

  public async pasteAsync(element: Element): Promise<boolean> {
    const handle = [...this.handles.values()].find(t => t.guest === element);
    return !Object.isUndefined(handle) && !handle.isClosed && await this.bridge.pasteIntoWebViewAsync(handle.moduleId, handle.id);
  }

  public watchDismissal(handle: WebViewHandle, watch: number | null): void {
    this.bridge.watchWebViewDismissal(handle.moduleId, handle.id, watch);
  }

  public watchLink(handle: WebViewHandle, isWatched: boolean): void {
    this.bridge.watchWebViewLink(handle.moduleId, handle.id, isWatched);
  }

  public sleepAsync(handle: WebViewHandle): Promise<WebViewSleepAnswer> {
    return this.askToSleepAsync(handle, false);
  }

  public async findAwakeReasonAsync(handle: WebViewHandle): Promise<WebViewSleepAnswer | null> {
    const answer = await this.askToSleepAsync(handle, true);
    return answer === WebViewSleepAnswer.Asleep ? null : answer;
  }

  private async askToSleepAsync(handle: WebViewHandle, isOnlyAsked: boolean): Promise<WebViewSleepAnswer> {
    if (!handle.isClosed && handle.isShown)
      return WebViewSleepAnswer.Shown;
    return WebViewService.require(handle.isClosed ? null : await this.bridge.sleepWebViewAsync(handle.moduleId, handle.id, isOnlyAsked));
  }

  public close(handle: WebViewHandle): void {
    this.end(handle, this.leaving.has(handle.tab.key));
  }

  public setLeaving(tab: Tab, isLeaving: boolean): void {
    if (isLeaving)
      this.leaving.add(tab.key);
    else
      this.leaving.delete(tab.key);
    for (const handle of this.handlesOf(tab))
      handle.frame.inert = isLeaving;
  }

  public async findMoveLossesAsync(tab: Tab): Promise<readonly WebViewSleepAnswer[]> {
    const losses = await Promise.all(this.handlesOf(tab).map(t => this.bridge.readWebViewMoveLossesAsync(t.moduleId, t.id)));
    return [...new Set(losses.flat())];
  }

  public withdrawOf(tab: Tab): void {
    for (const handle of this.handlesOf(tab))
      this.withdraw(handle);
  }

  public withdraw(handle: WebViewHandle): void {
    this.end(handle, true);
  }

  public checkPageAsync(handle: WebViewHandle, isLast: boolean): Promise<WebViewPageCheck> {
    return this.bridge.checkWebViewPageAsync(handle.moduleId, handle.id, isLast);
  }

  private end(handle: WebViewHandle, keepsSession: boolean): void {
    if (!handle.end())
      return;
    this.clearFullScreen(handle);
    this.bridge.closeWebView(handle.moduleId, handle.id, keepsSession);
    this.remove(handle);
  }

  private handlesOf(tab: Tab): readonly WebViewHandle[] {
    return [...this.handles.values()].filter(t => t.tab.key === tab.key);
  }

  private createFrame(): HTMLElement {
    const frame = this.document.createElement(Resources.divElement);
    frame.className = Resources.webViewFrameClass;
    WebViewService.style(frame, Resources.webViewFrameStyle);
    return frame;
  }

  private createGuest(partition: string, view: string): IWebViewGuest {
    const guest = this.document.createElement(Resources.webViewElement);
    guest.className = Resources.webViewGuestClass;
    WebViewService.style(guest, Resources.webViewGuestStyle);
    guest.setAttribute(Resources.webViewPartitionAttribute, partition);
    guest.setAttribute(Resources.webViewSourceAttribute, Resources.webViewStartAddress);
    guest.setAttribute(Resources.webViewPopupsAttribute, String.empty);
    guest.setAttribute(Resources.webViewPreferencesAttribute, `${Resources.webViewMarker}${view}`);
    return guest;
  }

  private focusForPerson(handle: WebViewHandle): void {
    const { guest } = handle;
    const focus = guest.focus.bind(guest);
    guest.focus = (options): void => {
      if (!guest.checkVisibility({ visibilityProperty: true }) || !Object.isNull(guest.closest(Resources.unfocusableWebViewSelector)))
        return;
      if (!this.automaticFocus.isRunning)
        handle.keptFocus = null;
      this.settleFocus(handle, () => {
        for (const other of this.handles.values())
          if (other !== handle)
            this.leave(other);
        focus(options);
      });
      this.tellFocus();
    };
  }

  private leave(handle: WebViewHandle): void {
    if (this.document.activeElement !== handle.guest)
      return;
    handle.guest.blur();
    this.lastEntered = null;
  }

  private tellFocus(): void {
    const handle = [...this.handles.values()].find(t => t.guest === this.document.activeElement);
    if (!Object.isUndefined(handle) && handle.guest !== this.lastEntered && (handle.agentInputs === 0 || Object.isNull(handle.keptFocus)))
      handle.guest.dispatchEvent(new FocusEvent(Resources.focusInEvent, { bubbles: true }));
  }

  private offerFocus(handle: WebViewHandle): void {
    if (handle.isShown)
      this.tabFocus.enterView(handle.tab, handle.guest);
  }

  private static showFromFirstPage(guest: IWebViewGuest): void {
    guest.addEventListener(Resources.webViewGuestAttachedEvent, () => guest.style.setProperty(Resources.opacityStyle, Resources.unseenOpacity));
    guest.addEventListener(Resources.webViewLoadCommitEvent, event => {
      if ("isMainFrame" in event && event.isMainFrame === true && "url" in event && event.url !== Resources.webViewStartAddress && event.url !== String.empty)
        guest.style.removeProperty(Resources.opacityStyle);
    });
  }

  private keep(test: (handle: WebViewHandle) => boolean): void {
    const handles = this.inOrder(this.document, test);
    if (handles.length > 0)
      this.bridge.keepWebViews(handles.map((t): readonly [string, string] => [t.moduleId, t.id]));
  }

  private expect(tab: Tab, element: HTMLElement): void {
    for (const handle of this.inOrder(element, t => t.tab.key === tab.key)) {
      this.bridge.expectWebView(handle.moduleId, handle.id);
      handle.pageWait.start();
    }
  }

  private inOrder(root: Document | HTMLElement, test: (handle: WebViewHandle) => boolean): WebViewHandle[] {
    const wanted = [...this.handles.values()].filter(t => !t.isClosed && test(t));
    if (wanted.length === 0)
      return [];
    const guests: readonly Element[] = [...root.getElementsByClassName(Resources.webViewGuestClass)];
    return wanted.filter(t => guests.includes(t.guest)).sort((first, second) => guests.indexOf(first.guest) - guests.indexOf(second.guest));
  }

  private attach(handle: WebViewHandle): void {
    if (handle.isClosed)
      return;
    handle.pageWait.stop();
    void this.bridge.attachWebViewAsync(handle.moduleId, handle.id, handle.guest.getWebContentsId()).then(isAttached => {
      if (!isAttached)
        this.withdraw(handle);
    }).catch((error: unknown) => this.errors.handleError(error));
  }

  private receive(event: WebViewEvent): void {
    if (event.kind === WebViewEventKind.Download)
      this.receiveDownload(event);
    const handle = this.handles.get(event.view);
    if (Object.isUndefined(handle) || handle.moduleId !== event.module)
      return;
    if (event.kind === WebViewEventKind.FullScreen)
      this.followFullScreen(handle, event);
    if (event.kind === WebViewEventKind.PictureInPicture && event.details[Resources.isAskedBackField] === true && !handle.isShown)
      this.layout.activate(handle.tab);
    if (event.kind === WebViewEventKind.DeveloperTools)
      this.followTools(handle, event);
    if (event.kind === WebViewEventKind.Key)
      this.presses.note(handle.moduleId);
    try {
      handle.receive(event);
    }
    catch (error) {
      this.errors.handleError(error);
    }
    if (event.kind === WebViewEventKind.ContextMenu && !handle.isClosed)
      this.pageMenus.show(handle, WebViewContextMenu.fromJson(event.details[Resources.menuField]));
    if (event.kind === WebViewEventKind.Controlled)
      this.control(handle, event.details[Resources.isControlledField] === true);
    if (event.kind === WebViewEventKind.Closed)
      this.forget(handle);
  }

  private followTools(handle: WebViewHandle, event: WebViewEvent): void {
    handle.hasDeveloperTools = event.details[Resources.isOpenField] === true;
    const dock = Object.values(WebViewToolsDock).find(t => t === event.details[Resources.dockField]) ?? null;
    const share = event.details[Resources.shareField];
    handle.developerToolsDock = handle.hasDeveloperTools ? dock : null;
    if (!handle.hasDeveloperTools || Object.isNull(dock) || dock === WebViewToolsDock.Window || !Object.isNumber(share)) {
      handle.dockedTools?.end();
      handle.dockedTools = null;
      return;
    }
    if (!Object.isNull(handle.dockedTools)) {
      handle.dockedTools.move(dock, share);
      return;
    }
    handle.dockedTools = new DockedTools(handle, dock, share, this.application, this.bridge, this.pageCover, t => this.errors.handleError(t));
  }

  private receiveDownload(event: WebViewEvent): void {
    const download = WebViewDownload.fromJson(event.details[Resources.webViewDownloadField]);
    for (const listener of [...this.downloadListeners.get(event.module) ?? []])
      try {
        listener(download);
      }
      catch (error) {
        this.errors.handleError(error);
      }
  }

  private receiveInput(input: IWebViewInput): void {
    const handle = this.handles.get(input.view);
    if (Object.isUndefined(handle) || handle.moduleId !== input.module)
      return;
    if (!Object.isUndefined(input.dismissal)) {
      this.dismiss(handle, input.dismissal);
      return;
    }
    if (!Object.isUndefined(input.link)) {
      this.tellLink(handle, input.link);
      return;
    }
    if (!Object.isUndefined(input.box)) {
      this.showPageBox(handle, input.box);
      return;
    }
    if (!Object.isUndefined(input.action)) {
      this.showSwipeArrow(handle, input.action);
      return;
    }
    if (input.kind === WebViewInputKind.BoxEnded) {
      if (handle.pageBox?.id === input.id)
        this.closePageBox(handle);
      return;
    }
    if (input.kind === WebViewInputKind.SitesHeld) {
      this.showSitesNotice(handle, input.offersDebianPackage === true);
      return;
    }
    if (input.kind === WebViewInputKind.SitesLeft) {
      handle.sitesNotice?.close();
      this.apply(handle);
      return;
    }
    if (input.kind === WebViewInputKind.MenuEnded) {
      this.pageMenus.end(handle);
      return;
    }
    const formatKeyring = WebViewService.KEYRING_TEXTS.get(input.kind);
    if (!Object.isUndefined(formatKeyring)) {
      this.showKeyringNotice(handle, formatKeyring(ProductName.current));
      return;
    }
    if (input.kind === WebViewInputKind.Refocus) {
      this.refocus(handle);
      return;
    }
    if (input.kind === WebViewInputKind.Renew) {
      this.renew(handle);
      return;
    }
    if (input.kind === WebViewInputKind.TopEdge) {
      this.fullScreenPageValue.update(t => t?.view === handle.id ? new FullScreenPage(t.view, t.site) : t);
      return;
    }
    if (input.kind === WebViewInputKind.Start) {
      if (handle.agentInputs === 0)
        handle.keptFocus = this.readPersonFocus(handle);
      handle.agentInputs += 1;
      handle.isFocusHeld = true;
      return;
    }
    if (input.kind === WebViewInputKind.Press) {
      handle.movedFocus = null;
      this.panes.noteOutsidePress(handle.guest);
    }
    if (handle.agentInputs === 0)
      return;
    if (input.kind === WebViewInputKind.Press) {
      handle.keptFocus = null;
      this.tellFocus();
      return;
    }
    handle.agentInputs -= 1;
    if (handle.agentInputs > 0)
      return;
    if (Object.isNull(handle.keptFocus))
      this.releaseFocus(handle);
    else if (this.document.activeElement === handle.guest)
      this.giveFocusBack(handle);
    handle.keptFocus = null;
  }

  private showSitesNotice(handle: WebViewHandle, offersDebianPackage: boolean): void {
    if (!Object.isNull(handle.sitesNotice))
      return;
    const notice = new WebViewLayer(handle, SitesNoticeComponent, this.application, () => {
      handle.sitesNotice = null;
    });
    notice.componentRef.setInput(nameof<SitesNoticeComponent>(t => t.offersDebianPackage), offersDebianPackage);
    handle.sitesNotice = notice;
    this.apply(handle);
  }

  private showKeyringNotice(handle: WebViewHandle, text: string): void {
    if (!Object.isNull(handle.keyringNotice))
      return;
    const notice = new WebViewLayer(handle, KeyringNoticeComponent, this.application, () => {
      handle.keyringNotice = null;
      WebViewService.style(handle.frame, Resources.webViewFrameStyle);
      WebViewService.style(handle.guest, Resources.webViewSizedGuestStyle);
    }, Resources.webViewLineStyle);
    notice.componentRef.setInput(nameof<KeyringNoticeComponent>(t => t.text), text);
    notice.componentRef.instance.closed.subscribe(() => notice.close());
    handle.keyringNotice = notice;
    WebViewService.style(handle.frame, Resources.webViewLineFrameStyle);
    WebViewService.style(handle.guest, Resources.webViewLineGuestStyle);
  }

  private showSwipeArrow(handle: WebViewHandle, action: WebViewAction | null): void {
    handle.swipeArrow?.close();
    if (Object.isNull(action) || !handle.isShown)
      return;
    const arrow = new WebViewLayer(handle, SwipeArrowComponent, this.application, () => {
      handle.swipeArrow = null;
    });
    arrow.componentRef.setInput(nameof<SwipeArrowComponent>(t => t.action), action);
    handle.swipeArrow = arrow;
  }

  private showPageBox(handle: WebViewHandle, box: PageBox): void {
    this.closePageBox(handle);
    if (!handle.isShown) {
      this.answerPageBox(handle, box.id, new PageBoxAnswer(PageBoxOutcome.Hidden));
      return;
    }
    const layer = new WebViewLayer(handle, PageBoxComponent, this.application, () => {
      handle.pageBox = null;
    });
    handle.pageBox = new ShownPageBox(box.id, layer);
    const { componentRef } = layer;
    componentRef.setInput(nameof<PageBoxComponent>(t => t.title), box.title);
    componentRef.setInput(nameof<PageBoxComponent>(t => t.text), box.words);
    componentRef.setInput(nameof<PageBoxComponent>(t => t.preset), box.kind === PageBoxKind.Prompt ? box.preset : null);
    componentRef.setInput(nameof<PageBoxComponent>(t => t.offersStop), box.offersStop);
    componentRef.setInput(nameof<PageBoxComponent>(t => t.cancelLabel), box.kind === PageBoxKind.Message ? null : Resources.cancelLabel);
    componentRef.setInput(nameof<PageBoxComponent>(t => t.acceptLabel), box.isSendAgain ? Resources.sendAgainLabel : Resources.okLabel);
    componentRef.setInput(nameof<PageBoxComponent>(t => t.startsAtCancel), box.isSendAgain);
    componentRef.setInput(nameof<PageBoxComponent>(t => t.takesFocus), box.isSendAgain || this.document.activeElement === handle.guest);
    componentRef.instance.answered.subscribe(answer => {
      this.closePageBox(handle);
      this.answerPageBox(handle, box.id, answer);
    });
    if (this.pageMenus.isOpenOn(handle)) {
      componentRef.changeDetectorRef.detectChanges();
      componentRef.instance.takeFocus();
      this.pageMenus.end(handle);
    }
    this.answerPageBox(handle, box.id, new PageBoxAnswer(PageBoxOutcome.Shown));
    this.resizeHeld(handle);
  }

  private resizeHeld(handle: WebViewHandle): void {
    if (!handle.wasFullScreen || Object.isNull(handle.pageBox) || !Object.isNull(this.document.fullscreenElement))
      return;
    handle.wasFullScreen = false;
    WebViewService.afterFrames(() => {
      handle.guest.style.setProperty(Resources.marginBottomProperty, Resources.resizeStep);
      WebViewService.afterFrames(() => handle.guest.style.removeProperty(Resources.marginBottomProperty));
    });
  }

  private static afterFrames(action: () => void): void {
    requestAnimationFrame(() => requestAnimationFrame(() => action()));
  }

  private closePageBox(handle: WebViewHandle): void {
    const box = handle.pageBox;
    if (Object.isNull(box))
      return;
    const hadFocus = box.hasFocus;
    box.layer.close();
    if (hadFocus && handle.isShown)
      this.returnFocus(handle);
  }

  private hidePageBox(handle: WebViewHandle): void {
    const id = handle.pageBox?.id;
    this.closePageBox(handle);
    if (!Object.isUndefined(id))
      this.answerPageBox(handle, id, new PageBoxAnswer(PageBoxOutcome.Hidden));
  }

  private answerPageBox(handle: WebViewHandle, id: number, answer: PageBoxAnswer): void {
    this.bridge.answerWebViewBox(handle.moduleId, handle.id, answer.toJson(id));
  }

  private dismiss(handle: WebViewHandle, dismissed: IWebViewDismissed): void {
    for (const listener of handle.takeDismissals(dismissed.watch))
      try {
        listener(dismissed.reason);
      }
      catch (error) {
        this.errors.handleError(error);
      }
  }

  private tellLink(handle: WebViewHandle, link: IWebViewLink | null): void {
    const inView = Object.isNull(link) ? null : { address: link.address, pointer: WebViewService.pointInView(handle, link.pointer) };
    for (const listener of handle.linkListeners)
      try {
        listener(inView);
      }
      catch (error) {
        this.errors.handleError(error);
      }
  }

  private static pointInView(handle: WebViewHandle, point: IWebViewPoint | null): IWebViewPoint | null {
    if (Object.isNull(point))
      return null;
    const box = handle.guest.getBoundingClientRect();
    return { x: point.x - box.left, y: point.y - box.top };
  }

  private press(handle: WebViewHandle, event: MouseEvent): void {
    if (!event.isTrusted || event.target !== handle.guest)
      return;
    handle.movedFocus = null;
    this.pressing.set(event.button, handle);
    this.deliverPress(handle, event, Resources.pressDownKind);
  }

  private releaseHistory(event: MouseEvent): void {
    const action = Resources.historyButtons.get(event.button);
    if (!event.defaultPrevented && !Object.isUndefined(action))
      this.goInHistory(event.target, action);
  }

  private pressHistory(event: KeyboardEvent): void {
    const action = event.defaultPrevented || event.isComposing ? null : WebViewHistoryKeys.find(event, this.bridge.platform);
    if (Object.isNull(action) || Object.isNull(this.findHistory(event.target)))
      return;
    if (!this.bridge.isMac && event.target instanceof HTMLElement && EditTarget.isEditable(event.target)) {
      event.stopPropagation();
      return;
    }
    event.preventDefault();
    if (!event.repeat)
      this.goInHistory(event.target, action);
  }

  private goInHistory(target: EventTarget | null, action: WebViewAction): void {
    const handle = this.findHistory(target);
    if (!Object.isNull(handle))
      this.receive(new WebViewEvent(handle.moduleId, handle.id, WebViewEventKind.History, { [Resources.historyActionField]: action }));
  }

  private findHistory(target: EventTarget | null): WebViewHandle | null {
    const content = target instanceof Element ? target.closest<HTMLElement>(Resources.tabContentSelector) : null;
    const handles = [...this.handles.values()].filter(t => t.history && t.tab.key === content?.dataset[Resources.tabContentData]);
    return handles.find(t => t.isWanted) ?? handles.at(-1) ?? null;
  }

  private refocus(handle: WebViewHandle): void {
    if (this.document.activeElement !== handle.guest)
      return;
    handle.guest.blur();
    this.returnFocus(handle);
  }

  private renew(handle: WebViewHandle): void {
    const { guest, frame } = handle;
    const hadFocus = this.document.activeElement === guest;
    const next = guest.nextSibling;
    guest.remove();
    frame.insertBefore(guest, next);
    handle.pageWait.start();
    if (!hadFocus)
      return;
    this.returnFocus(handle);
    guest.addEventListener(Resources.webViewGuestAttachedEvent, () => {
      if (this.document.activeElement === this.document.body)
        this.returnFocus(handle);
    }, { once: true });
  }

  private returnFocus(handle: WebViewHandle): void {
    if (Object.isNull(handle.keptFocus))
      handle.guest.focus({ preventScroll: true });
    else
      this.giveFocusBack(handle);
  }

  private release(event: MouseEvent): void {
    const handle = this.pressing.get(event.button);
    this.pressing.delete(event.button);
    const isPassed = this.passed.delete(event.button);
    if (event.isTrusted && !Object.isUndefined(handle) && (isPassed || handle.guest === event.target))
      this.deliverPress(handle, event, Resources.pressUpKind);
  }

  private drag(event: MouseEvent): void {
    const drags = new Map<WebViewHandle, number>();
    for (const button of event.isTrusted ? this.passed : []) {
      const handle = this.pressing.get(button);
      if (!Object.isUndefined(handle))
        drags.set(handle, button);
    }
    for (const [handle, button] of drags)
      this.deliverPress(handle, event, Resources.pressMoveKind, button);
  }

  private deliverPress(handle: WebViewHandle, event: MouseEvent, kind: string, button: number = event.button): void {
    const box = handle.guest.getBoundingClientRect();
    const held = [event.shiftKey, event.ctrlKey, event.altKey, event.metaKey];
    this.bridge.pressWebView(handle.moduleId, handle.id, {
      [Resources.kindField]: kind,
      [Resources.xField]: event.clientX - box.left,
      [Resources.yField]: event.clientY - box.top,
      [Resources.pressButtonField]: button,
      [Resources.pressCountField]: Math.max(1, event.detail),
      [Resources.pressModifiersField]: Resources.pressModifiers.filter((_, index) => held[index]),
      ...this.passed.has(button) ? { [Resources.globalXField]: event.screenX, [Resources.globalYField]: event.screenY } : {}
    });
  }

  private readPersonFocus(handle: WebViewHandle): HTMLElement | null {
    const active = this.document.activeElement;
    const view = [...this.handles.values()].find(t => t.guest === active);
    const place = Object.isUndefined(view) ? active : WebViewService.readPlaceBehind(view) ?? active;
    if (place === handle.guest)
      return null;
    return place instanceof HTMLElement ? place : this.document.body;
  }

  private static readPlaceBehind(handle: WebViewHandle): HTMLElement | SVGElement | null {
    if (handle.agentInputs > 0)
      return handle.keptFocus;
    return WebViewService.isLate(handle) ? handle.movedFocus : null;
  }

  private followPersonFocus(target: EventTarget | null): void {
    if (!(target instanceof HTMLElement) || this.automaticFocus.isRunning || this.isGivingBack(target))
      return;
    for (const handle of this.handles.values())
      if (handle.agentInputs > 0 && target !== handle.guest && handle.pageBox?.holds(target) !== true)
        handle.keptFocus = target;
  }

  private isGivingBack(target: Element): boolean {
    return [...this.handles.values()].some(t => t.guest === target && t.agentInputs > 0 && !Object.isNull(t.keptFocus));
  }

  private followMovedFocus(target: EventTarget | null): void {
    if (!(target instanceof HTMLElement || target instanceof SVGElement) || this.isGivingBack(target))
      return;
    for (const handle of this.handles.values())
      if (!Object.isNull(handle.settling) && target !== handle.guest)
        handle.movedFocus = target;
  }

  private settleFocus(handle: WebViewHandle, focus: () => void = () => undefined): void {
    const settling = Symbol();
    handle.settling = settling;
    handle.movedFocus = null;
    const end = (): void => {
      if (handle.settling === settling)
        this.endSettling(handle);
    };
    focus();
    void this.bridge.readInFrontAsync().then(end, end);
  }

  private endSettling(handle: WebViewHandle): void {
    const moved = handle.movedFocus;
    handle.settling = null;
    handle.movedFocus = null;
    if (handle.agentInputs > 0 || this.document.activeElement !== handle.guest)
      return;
    if (moved?.isConnected === true)
      moved.focus({ preventScroll: true });
    this.tellFocus();
  }

  private static isLate(handle: WebViewHandle): boolean {
    return handle.agentInputs === 0 && handle.movedFocus?.isConnected === true;
  }

  private noteFocus(handle: WebViewHandle, event: Event): void {
    if (Object.isNull(handle.settling))
      this.settleFocus(handle);
    if (WebViewService.isLate(handle)) {
      event.stopPropagation();
      return;
    }
    if (handle.agentInputs === 0) {
      this.releaseFocus(handle);
      return;
    }
    this.giveFocusBack(handle);
    if (this.document.activeElement !== handle.guest)
      event.stopPropagation();
  }

  private giveFocusBack(handle: WebViewHandle): void {
    const kept = handle.keptFocus;
    if (Object.isNull(kept))
      return;
    if (kept !== this.document.body && kept.isConnected)
      kept.focus({ preventScroll: true });
    else {
      handle.guest.blur();
      this.lastEntered = null;
    }
  }

  private releaseFocus(handle: WebViewHandle): void {
    if (!handle.isFocusHeld)
      return;
    handle.isFocusHeld = false;
    this.bridge.releaseWebViewFocus(handle.moduleId, handle.id);
  }

  private follow(layout: Layout, shownTabs: ReadonlySet<string>): void {
    this.shownTabs = shownTabs;
    for (const handle of [...this.handles.values()]) {
      this.select(handle);
      const isOpen = layout.isOpen(handle.tab);
      const isLeaving = handle.hasClosedTab || !isOpen;
      handle.hasClosedTab = isLeaving;
      if (isLeaving && (isOpen || !shownTabs.has(handle.tab.key)))
        this.close(handle);
      else
        this.apply(handle);
    }
  }

  private followFullScreen(handle: WebViewHandle, event: WebViewEvent): void {
    handle.isFullScreen = event.details[Resources.isFullScreenField] === true;
    if (handle.isFullScreen && handle.isShown) {
      handle.wasFullScreen = true;
      for (const other of [...this.handles.values()].filter(t => t !== handle))
        WebViewService.uncover(other);
      if (!handle.frame.contains(this.document.fullscreenElement))
        WebViewService.cover(handle);
      this.fullScreenPageValue.set(new FullScreenPage(handle.id, FullScreenPage.siteOf(event.details[Resources.webViewOriginField])));
      this.applyFullScreen();
    }
    else
      this.clearFullScreen(handle);
    handle.dockedTools?.update();
    if (!handle.isShown)
      this.leaveFullScreen(handle);
  }

  private applyFullScreen(): void {
    for (const handle of this.handles.values())
      if (handle.frame.contains(this.document.fullscreenElement) && this.fullScreenPageValue()?.view !== handle.id)
        handle.guest.style.setProperty(Resources.visibilityProperty, Resources.hiddenVisibility);
      else
        handle.guest.style.removeProperty(Resources.visibilityProperty);
  }

  private keepCovering(): void {
    const page = this.fullScreenPageValue();
    const handle = [...this.handles.values()].find(t => t.id === page?.view);
    if (Object.isUndefined(handle) || Object.isNull(this.document.fullscreenElement) || handle.frame.contains(this.document.fullscreenElement))
      return;
    WebViewService.uncover(handle);
    WebViewService.cover(handle);
  }

  private clearFullScreen(handle: WebViewHandle): void {
    if (this.fullScreenPageValue()?.view !== handle.id)
      return;
    this.fullScreenPageValue.set(null);
    this.applyFullScreen();
    WebViewService.uncover(handle);
    if (!Object.isNull(this.document.fullscreenElement))
      void this.document.exitFullscreen().catch(() => undefined);
  }

  private leaveFullScreen(handle: WebViewHandle): void {
    if (handle.isFullScreen)
      void this.bridge.actOnWebViewAsync(handle.moduleId, handle.id, WebViewAction.LeaveFullScreen).catch((error: unknown) => this.errors.handleError(error));
  }

  private control(handle: WebViewHandle, isControlled: boolean): void {
    if (handle.isControlled === isControlled)
      return;
    handle.isControlled = isControlled;
    this.applyVisibility(handle);
    this.applyPointerEvents(handle);
    this.paint(handle.tab);
  }

  private applyPane(handle: WebViewHandle): void {
    for (const other of this.othersOfPane(handle))
      this.apply(other);
    this.apply(handle);
  }

  private select(handle: WebViewHandle): void {
    const isSelected = this.shownTabs.has(handle.tab.key);
    if (isSelected === handle.isSelected)
      return;
    handle.isSelected = isSelected;
    this.bridge.setWebViewSelected(handle.moduleId, handle.id, isSelected);
  }

  private apply(handle: WebViewHandle): void {
    const isShown = (handle.isWanted || this.showsNoticeAlone(handle)) && this.shownTabs.has(handle.tab.key);
    if (isShown === handle.isShown)
      return;
    handle.isShown = isShown;
    this.bridge.setWebViewShown(handle.moduleId, handle.id, isShown);
    if (!isShown) {
      this.leaveFullScreen(handle);
      this.hidePageBox(handle);
      this.leave(handle);
      handle.swipeArrow?.close();
    }
    this.applyVisibility(handle);
    this.applyPointerEvents(handle);
    handle.dockedTools?.update();
    this.offerFocus(handle);
  }

  private showsNoticeAlone(handle: WebViewHandle): boolean {
    return !Object.isNull(handle.sitesNotice) && !this.othersOfPane(handle).some(t => t.isWanted);
  }

  private othersOfPane(handle: WebViewHandle): readonly WebViewHandle[] {
    return [...this.handles.values()].filter(t => t !== handle && t.moduleId === handle.moduleId && t.pane.equals(handle.pane));
  }

  private applyVisibility(handle: WebViewHandle): void {
    if (handle.isShown || handle.isControlled)
      handle.frame.style.removeProperty(Resources.visibilityProperty);
    else
      handle.frame.style.setProperty(Resources.visibilityProperty, Resources.hiddenVisibility);
    const isBehind = !handle.isShown && handle.isControlled;
    handle.frame.classList.toggle(Resources.behindWebViewClass, isBehind);
    if (isBehind)
      handle.frame.style.setProperty(Resources.zIndexProperty, Resources.behindZIndex);
    else
      handle.frame.style.removeProperty(Resources.zIndexProperty);
  }

  private paint(tab: Tab): void {
    this.liveViews.paint(tab.key, [...this.handles.values()].some(t => t.tab.key === tab.key && t.isControlled));
  }

  private passThrough(isDragging: boolean): void {
    this.isDragging = isDragging;
    for (const handle of [...this.handles.values()])
      this.applyPointerEvents(handle);
  }

  private keepResizing(isResizing: boolean): void {
    if (isResizing === this.isResizing)
      return;
    this.isResizing = isResizing;
    for (const handle of this.handles.values())
      this.applyPointerEvents(handle);
  }

  private applyPointerEvents(handle: WebViewHandle): void {
    if (this.isDragging || this.isResizing || (handle.isControlled && !handle.isShown))
      handle.guest.style.setProperty(Resources.pointerEventsProperty, Resources.noPointerEvents);
    else
      handle.guest.style.removeProperty(Resources.pointerEventsProperty);
  }

  private forget(handle: WebViewHandle): void {
    if (handle.end())
      this.remove(handle);
  }

  private remove(handle: WebViewHandle): void {
    this.handles.delete(handle.id);
    this.paneKeys.remove(handle.id);
    this.pageMenus.end(handle);
    handle.dockedTools?.end();
    handle.layer?.close();
    handle.sitesNotice?.close();
    handle.keyringNotice?.close();
    handle.pageBox?.layer.close();
    handle.swipeArrow?.close();
    handle.frame.remove();
    if (handle.isControlled)
      this.paint(handle.tab);
  }

  private static moves(tab: Tab, from: Layout, to: Layout): boolean {
    const before = from.groupOf(tab);
    const after = to.groupOf(tab);
    return !Object.isNull(before) && !Object.isNull(after) && before.id !== after.id;
  }

  private static panesOf(layout: Layout): JsonObject[] {
    return layout.groups.flatMap(t => t.tabs)
      .sort((first, second) => first.key.localeCompare(second.key))
      .map(t => ({ [Resources.nameField]: t.name, ...Object.isUndefined(t.instance) ? {} : { [Resources.instanceField]: t.instance } }));
  }

  private static cover(handle: WebViewHandle): void {
    handle.frame.popover = Resources.manualPopover;
    WebViewService.style(handle.frame, Resources.webViewCoverStyle);
    handle.frame.togglePopover(true);
  }

  private static uncover(handle: WebViewHandle): void {
    handle.frame.popover = null;
    for (const name of Object.keys(Resources.webViewCoverStyle))
      handle.frame.style.removeProperty(name);
    WebViewService.style(handle.frame, Resources.webViewFrameStyle);
    if (!Object.isNull(handle.keyringNotice))
      WebViewService.style(handle.frame, Resources.webViewLineFrameStyle);
  }

  private static style(element: HTMLElement, properties: Readonly<Record<string, string>>): void {
    for (const [name, value] of Object.entries(properties))
      element.style.setProperty(name, value);
  }

  private static require<T>(answer: T | null): T {
    if (Object.isNull(answer))
      throw new WebViewClosedException();
    return answer;
  }
}
