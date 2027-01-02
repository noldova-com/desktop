/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Type } from "@angular/core";
import { type WebViewDownloads, type WebViewEvent, WebViewNavigation, WebViewNavigationKind, type WebViewPane, type WebViewPermissionAnswer, WebViewSleepAnswer, type WebViewZooms } from "@noldova/desktop.protocol";

import type { WebViewDismissal } from "../../src/app/enums/web-view-dismissal";
import type { IOwnedWebView } from "../../src/app/interfaces/i-owned-web-view";
import type { IWebViewFindOptions } from "../../src/app/interfaces/i-web-view-find-options";
import type { IWebViewFound } from "../../src/app/interfaces/i-web-view-found";
import type { IWebViewLayer } from "../../src/app/interfaces/i-web-view-layer";
import type { IWebViewLink } from "../../src/app/interfaces/i-web-view-link";
import { FixtureLayerMissingException } from "../exceptions/fixture-layer-missing.exception";

export class WebViewHandleFixture implements IOwnedWebView {
  public readonly id: string;
  public readonly pane: WebViewPane;
  public readonly profileKey: string;
  public readonly anchorName: string = "--view";
  public readonly calls: string[] = [];
  public readonly listeners: Set<(event: WebViewEvent) => void> = new Set();
  public readonly dismissals: Set<(reason: WebViewDismissal) => void> = new Set();
  public readonly links: Set<(link: IWebViewLink | null) => void> = new Set();
  public isClosed: boolean = false;
  public isFullScreen: boolean = false;
  public hasDeveloperTools: boolean = false;

  public constructor(id: string, pane: WebViewPane, profileKey: string) {
    this.id = id;
    this.pane = pane;
    this.profileKey = profileKey;
  }

  public mount(host: HTMLElement): void {
    this.calls.push(`mount ${host.localName}`);
  }

  public show(): void {
    this.calls.push("show");
  }

  public hide(): void {
    this.calls.push("hide");
  }

  public async openLayerAsync<T>(load: () => Promise<Type<T>>): Promise<IWebViewLayer<T>> {
    this.calls.push("openLayer");
    await load();
    throw new FixtureLayerMissingException();
  }

  public navigateAsync(url: string): Promise<WebViewNavigation> {
    return this.answerAsync(`navigate ${url}`);
  }

  public goBackAsync(): Promise<WebViewNavigation> {
    return this.answerAsync("back");
  }

  public goForwardAsync(): Promise<WebViewNavigation> {
    return this.answerAsync("forward");
  }

  public reloadAsync(): Promise<WebViewNavigation> {
    return this.answerAsync("reload");
  }

  public stopAsync(): Promise<WebViewNavigation> {
    return this.answerAsync("stop");
  }

  public leaveFullScreenAsync(): Promise<void> {
    this.calls.push("leave full screen");
    return Promise.resolve();
  }

  public setDownloadsAsync(choice: WebViewDownloads): Promise<void> {
    this.calls.push(`downloads ${choice}`);
    return Promise.resolve();
  }

  public answerPermissionAsync(question: string, answer: WebViewPermissionAnswer): Promise<boolean> {
    this.calls.push(`permission ${question} ${answer}`);
    return Promise.resolve(true);
  }

  public answerAppLinkAsync(question: string, isOpened: boolean): Promise<boolean> {
    this.calls.push(`app link ${question} ${isOpened}`);
    return Promise.resolve(true);
  }

  public setMutedAsync(isMuted: boolean): Promise<boolean> {
    this.calls.push(`muted ${isMuted}`);
    return Promise.resolve(true);
  }

  public openUntrustedAsync(question: string): Promise<boolean> {
    this.calls.push(`untrusted ${question}`);
    return Promise.resolve(true);
  }

  public answerSignInAsync(question: string, name: string | null, password: string | null): Promise<boolean> {
    this.calls.push(`sign-in ${question} ${name} ${password}`);
    return Promise.resolve(true);
  }

  public answerSecurityKeyAsync(request: string, account: string | null): Promise<boolean> {
    this.calls.push(`security-key ${request} ${account}`);
    return Promise.resolve(true);
  }

  public getZoomAsync(): Promise<number> {
    return this.zoomAsync("zoom");
  }

  public setZoomAsync(factor: number): Promise<number> {
    return this.zoomAsync(`zoom ${factor}`);
  }

  public async setZoomsAsync(zooms: WebViewZooms): Promise<void> {
    await this.zoomAsync(`zooms ${JSON.stringify(zooms.toJson())}`);
  }

  public zoomInAsync(): Promise<number> {
    return this.zoomAsync("zoom in");
  }

  public zoomOutAsync(): Promise<number> {
    return this.zoomAsync("zoom out");
  }

  public findAsync(text: string, options: IWebViewFindOptions = {}): Promise<IWebViewFound> {
    return this.foundAsync(`find ${text} ${String(options.matchCase ?? false)}`);
  }

  public findNextAsync(): Promise<IWebViewFound> {
    return this.foundAsync("find next");
  }

  public findPreviousAsync(): Promise<IWebViewFound> {
    return this.foundAsync("find previous");
  }

  public endFind(): void {
    this.calls.push("end find");
  }

  public openDeveloperToolsAsync(): Promise<boolean> {
    this.calls.push("open developer tools");
    return Promise.resolve(true);
  }

  public closeDeveloperToolsAsync(): Promise<void> {
    this.calls.push("close developer tools");
    return Promise.resolve();
  }

  public subscribe(listener: (event: WebViewEvent) => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public watchDismissal(listener: (reason: WebViewDismissal) => void): () => void {
    this.dismissals.add(listener);
    return () => this.dismissals.delete(listener);
  }

  public watchLink(listener: (link: IWebViewLink | null) => void): () => void {
    this.links.add(listener);
    return () => this.links.delete(listener);
  }

  public sleepAsync(): Promise<WebViewSleepAnswer> {
    this.calls.push("sleep");
    return Promise.resolve(WebViewSleepAnswer.Asleep);
  }

  public findAwakeReasonAsync(): Promise<WebViewSleepAnswer | null> {
    this.calls.push("find awake reason");
    return Promise.resolve(null);
  }

  public withdraw(): void {
    this.calls.push("withdraw");
    this.isClosed = true;
  }

  public close(): void {
    this.calls.push("close");
    this.isClosed = true;
  }

  private zoomAsync(call: string): Promise<number> {
    this.calls.push(call);
    return Promise.resolve(1);
  }

  private foundAsync(call: string): Promise<IWebViewFound> {
    this.calls.push(call);
    return Promise.resolve({ matches: 0, active: 0, isTimedOut: false, isEnded: false });
  }

  private answerAsync(call: string): Promise<WebViewNavigation> {
    this.calls.push(call);
    return Promise.resolve(new WebViewNavigation(WebViewNavigationKind.Started));
  }
}
