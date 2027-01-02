/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Injector, Type } from "@angular/core";
import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { WebViewAction, type WebViewDownloads, type WebViewEvent, type WebViewInfo, type WebViewNavigation, type WebViewPane, type WebViewPermissionAnswer, type WebViewSleepAnswer, type WebViewToolsDock, type WebViewZooms } from "@noldova/desktop.protocol";

import type { WebViewDismissal } from "../enums/web-view-dismissal.js";
import type { IBrowserFile } from "../interfaces/i-browser-file.js";
import type { IWebViewFindOptions } from "../interfaces/i-web-view-find-options.js";
import type { IWebViewFound } from "../interfaces/i-web-view-found.js";
import type { IWebViewLink } from "../interfaces/i-web-view-link.js";
import type { IWebViewGuest } from "../interfaces/i-web-view-guest.js";
import type { IOwnedWebView } from "../interfaces/i-owned-web-view.js";
import type { IWebViewLayer } from "../interfaces/i-web-view-layer.js";
import type { IWebViewNavigateOptions } from "../interfaces/i-web-view-navigate-options.js";
import type { WebViewService } from "../services/web-view.service.js";
import type { DockedTools } from "./docked-tools.js";
import type { Tab } from "./layout/tab.js";
import type { ShownPageBox } from "./shown-page-box.js";
import { WebViewPageWait } from "./web-view-page-wait.js";
import { Resources } from "../../resources.js";

export class WebViewHandle implements IOwnedWebView {
  private readonly host: WebViewService;
  private readonly listeners: Set<(event: WebViewEvent) => void> = new Set();
  private readonly dismissals: Set<(reason: WebViewDismissal) => void> = new Set();
  private readonly links: Set<(link: IWebViewLink | null) => void> = new Set();
  private isClosedValue: boolean = false;
  private dismissalWatch: number = 0;

  public readonly id: string;
  public readonly moduleId: string;
  public readonly pane: WebViewPane;
  public readonly profileKey: string;
  public readonly tab: Tab;
  public readonly injector: Injector;
  public readonly frame: HTMLElement;
  public readonly guest: IWebViewGuest;
  public readonly pageWait: WebViewPageWait;
  public readonly history: boolean;
  public layer: IWebViewLayer<unknown> | null = null;
  public sitesNotice: IWebViewLayer<unknown> | null = null;
  public keyringNotice: IWebViewLayer<unknown> | null = null;
  public pageBox: ShownPageBox | null = null;
  public swipeArrow: IWebViewLayer<unknown> | null = null;
  public isWanted: boolean = false;
  public isShown: boolean = false;
  public isSelected: boolean | null = null;
  public isControlled: boolean = false;
  public isFullScreen: boolean = false;
  public wasFullScreen: boolean = false;
  public hasDeveloperTools: boolean = false;
  public developerToolsDock: WebViewToolsDock | null = null;
  public dockedTools: DockedTools | null = null;
  public agentInputs: number = 0;
  public keptFocus: HTMLElement | null = null;
  public isFocusHeld: boolean = false;
  public settling: symbol | null = null;
  public movedFocus: HTMLElement | SVGElement | null = null;
  public hasClosedTab: boolean = false;

  public constructor(info: WebViewInfo, tab: Tab, injector: Injector, host: WebViewService, frame: HTMLElement, guest: IWebViewGuest, history: boolean = false) {
    this.id = info.id;
    this.moduleId = info.module;
    this.pane = info.pane;
    this.profileKey = info.profileKey;
    this.tab = tab;
    this.injector = injector;
    this.host = host;
    this.frame = frame;
    this.guest = guest;
    this.history = history;
    this.pageWait = new WebViewPageWait(guest, isLast => host.checkPageAsync(this, isLast));
  }

  public get anchorName(): string {
    return `${Resources.webViewAnchorPrefix}${this.id}`;
  }

  public get isClosed(): boolean {
    return this.isClosedValue;
  }

  public get linkListeners(): readonly ((link: IWebViewLink | null) => void)[] {
    return [...this.links];
  }

  public mount(host: HTMLElement): void {
    if (!this.isClosedValue)
      this.host.mount(this, host);
  }

  public show(): void {
    if (!this.isClosedValue)
      this.host.show(this);
  }

  public hide(): void {
    if (!this.isClosedValue)
      this.host.hide(this);
  }

  public openLayerAsync<T>(load: () => Promise<Type<T>>): Promise<IWebViewLayer<T>> {
    return this.host.openLayerAsync(this, load);
  }

  public navigateAsync(url: string, options: IWebViewNavigateOptions = {}): Promise<WebViewNavigation> {
    return this.host.navigateAsync(this, url, options.isOpening ?? false, options.countsAsPress ?? false, options.keepsAsking ?? false, options.opensLocal ?? false,
      options.pageOrigin, options.form, options.isTyped, options.linkPress);
  }

  public goBackAsync(): Promise<WebViewNavigation> {
    return this.host.actAsync(this, WebViewAction.Back);
  }

  public goForwardAsync(): Promise<WebViewNavigation> {
    return this.host.actAsync(this, WebViewAction.Forward);
  }

  public chooseBrowserFileAsync(): Promise<IBrowserFile | null> {
    return this.host.chooseBrowserFileAsync(this);
  }

  public reloadAsync(): Promise<WebViewNavigation> {
    return this.host.actAsync(this, WebViewAction.Reload);
  }

  public stopAsync(): Promise<WebViewNavigation> {
    return this.host.actAsync(this, WebViewAction.Stop);
  }

  public async leaveFullScreenAsync(): Promise<void> {
    await this.host.actAsync(this, WebViewAction.LeaveFullScreen);
  }

  public setDownloadsAsync(choice: WebViewDownloads): Promise<void> {
    return this.host.setDownloadsAsync(this, choice);
  }

  public answerPermissionAsync(question: string, answer: WebViewPermissionAnswer): Promise<boolean> {
    return this.host.answerPermissionAsync(this, question, answer);
  }

  public answerAppLinkAsync(question: string, isOpened: boolean): Promise<boolean> {
    return this.host.answerAppLinkAsync(this, question, isOpened);
  }

  public setMutedAsync(isMuted: boolean): Promise<boolean> {
    return this.host.setMutedAsync(this, isMuted);
  }

  public openUntrustedAsync(question: string): Promise<boolean> {
    return this.host.openUntrustedAsync(this, question);
  }

  public answerSignInAsync(question: string, name: string | null, password: string | null): Promise<boolean> {
    return this.host.answerSignInAsync(this, question, name, password);
  }

  public answerSecurityKeyAsync(request: string, account: string | null): Promise<boolean> {
    return this.host.answerSecurityKeyAsync(this, request, account);
  }

  public getZoomAsync(): Promise<number> {
    return this.host.zoomAsync(this, null);
  }

  public async setZoomAsync(factor: number): Promise<number> {
    if (!Number.isFinite(factor) || factor <= 0)
      throw new ArgumentException(Resources.webViewZoomInvalid, Resources.factorParameterName);
    return await this.host.zoomAsync(this, factor);
  }

  public async setZoomsAsync(zooms: WebViewZooms): Promise<void> {
    await this.host.zoomAsync(this, zooms.toJson());
  }

  public zoomInAsync(): Promise<number> {
    return this.host.zoomAsync(this, Resources.webViewZoomIn);
  }

  public zoomOutAsync(): Promise<number> {
    return this.host.zoomAsync(this, Resources.webViewZoomOut);
  }

  public findAsync(text: string, options: IWebViewFindOptions = {}): Promise<IWebViewFound> {
    return this.host.findAsync(this, { [Resources.webViewTextField]: text, [Resources.webViewMatchCaseField]: options.matchCase ?? false });
  }

  public findNextAsync(): Promise<IWebViewFound> {
    return this.host.findAsync(this, Resources.webViewFindNext);
  }

  public findPreviousAsync(): Promise<IWebViewFound> {
    return this.host.findAsync(this, Resources.webViewFindPrevious);
  }

  public endFind(): void {
    this.host.endFind(this);
  }

  public openDeveloperToolsAsync(dock?: WebViewToolsDock): Promise<boolean> {
    return this.host.openDeveloperToolsAsync(this, dock);
  }

  public closeDeveloperToolsAsync(): Promise<void> {
    return this.host.closeDeveloperToolsAsync(this);
  }

  public subscribe(listener: (event: WebViewEvent) => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  public watchDismissal(listener: (reason: WebViewDismissal) => void): () => void {
    if (this.isClosedValue)
      return () => undefined;
    const added = (reason: WebViewDismissal): void => listener(reason);
    if (this.dismissals.size === 0) {
      this.dismissalWatch += 1;
      this.host.watchDismissal(this, this.dismissalWatch);
    }
    this.dismissals.add(added);
    return () => {
      if (this.dismissals.delete(added) && this.dismissals.size === 0)
        this.host.watchDismissal(this, null);
    };
  }

  public watchLink(listener: (link: IWebViewLink | null) => void): () => void {
    if (this.isClosedValue)
      return () => undefined;
    const added = (link: IWebViewLink | null): void => listener(link);
    this.links.add(added);
    if (this.links.size === 1)
      this.host.watchLink(this, true);
    return () => {
      if (this.links.delete(added) && this.links.size === 0)
        this.host.watchLink(this, false);
    };
  }

  public sleepAsync(): Promise<WebViewSleepAnswer> {
    return this.host.sleepAsync(this);
  }

  public findAwakeReasonAsync(): Promise<WebViewSleepAnswer | null> {
    return this.host.findAwakeReasonAsync(this);
  }

  public withdraw(): void {
    this.host.withdraw(this);
  }

  public close(): void {
    this.host.close(this);
  }

  public receive(event: WebViewEvent): void {
    for (const listener of [...this.listeners])
      listener(event);
  }

  public takeDismissals(watch: number): readonly ((reason: WebViewDismissal) => void)[] {
    if (watch !== this.dismissalWatch)
      return [];
    const taken = [...this.dismissals];
    this.dismissals.clear();
    return taken;
  }

  public end(): boolean {
    if (this.isClosedValue)
      return false;
    this.isClosedValue = true;
    this.pageWait.stop();
    this.isFullScreen = false;
    this.hasDeveloperTools = false;
    this.developerToolsDock = null;
    this.dockedTools?.end();
    this.dockedTools = null;
    this.listeners.clear();
    this.dismissals.clear();
    this.links.clear();
    return true;
  }
}
