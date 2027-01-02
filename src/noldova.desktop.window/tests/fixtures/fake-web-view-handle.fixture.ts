/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Type } from "@angular/core";

import type { WebViewEvent, WebViewPane, WebViewToolsDock } from "@noldova/desktop.protocol";
import { Fake } from "@noldova/desktop.protocol/testing";

import type { WebViewDismissal } from "../../src/app/enums/web-view-dismissal";
import type { IWebViewHandle } from "../../src/app/interfaces/i-web-view-handle";
import type { IWebViewLayer } from "../../src/app/interfaces/i-web-view-layer";
import type { IWebViewLink } from "../../src/app/interfaces/i-web-view-link";

export class FakeWebViewHandle extends Fake<IWebViewHandle> implements IWebViewHandle {
  private readonly listeners: Set<(event: WebViewEvent) => void> = new Set<(event: WebViewEvent) => void>();
  private readonly dismissals: Set<(reason: WebViewDismissal) => void> = new Set<(reason: WebViewDismissal) => void>();
  private readonly links: Set<(link: IWebViewLink | null) => void> = new Set<(link: IWebViewLink | null) => void>();

  public readonly mount: IWebViewHandle["mount"] = (...args) => this.tell("mount", args, this.answers.mount);
  public readonly show: IWebViewHandle["show"] = (...args) => this.tell("show", args, this.answers.show);
  public readonly hide: IWebViewHandle["hide"] = (...args) => this.tell("hide", args, this.answers.hide);
  public readonly chooseBrowserFileAsync: NonNullable<IWebViewHandle["chooseBrowserFileAsync"]> = (...args) => this.respondAsync("chooseBrowserFileAsync", args, this.answers.chooseBrowserFileAsync);
  public readonly navigateAsync: IWebViewHandle["navigateAsync"] = (...args) => this.respondAsync("navigateAsync", args, this.answers.navigateAsync);
  public readonly goBackAsync: IWebViewHandle["goBackAsync"] = (...args) => this.respondAsync("goBackAsync", args, this.answers.goBackAsync);
  public readonly goForwardAsync: IWebViewHandle["goForwardAsync"] = (...args) => this.respondAsync("goForwardAsync", args, this.answers.goForwardAsync);
  public readonly reloadAsync: IWebViewHandle["reloadAsync"] = (...args) => this.respondAsync("reloadAsync", args, this.answers.reloadAsync);
  public readonly stopAsync: IWebViewHandle["stopAsync"] = (...args) => this.respondAsync("stopAsync", args, this.answers.stopAsync);
  public readonly leaveFullScreenAsync: IWebViewHandle["leaveFullScreenAsync"] = (...args) => this.respondAsync("leaveFullScreenAsync", args, this.answers.leaveFullScreenAsync);
  public readonly setDownloadsAsync: IWebViewHandle["setDownloadsAsync"] = (...args) => this.respondAsync("setDownloadsAsync", args, this.answers.setDownloadsAsync);
  public readonly answerPermissionAsync: IWebViewHandle["answerPermissionAsync"] =
    (...args) => this.respondAsync("answerPermissionAsync", args, this.answers.answerPermissionAsync);
  public readonly answerAppLinkAsync: NonNullable<IWebViewHandle["answerAppLinkAsync"]> = (...args) => this.respondAsync("answerAppLinkAsync", args, this.answers.answerAppLinkAsync);
  public readonly setMutedAsync: NonNullable<IWebViewHandle["setMutedAsync"]> = (...args) => this.respondAsync("setMutedAsync", args, this.answers.setMutedAsync);
  public readonly openUntrustedAsync: NonNullable<IWebViewHandle["openUntrustedAsync"]> = (...args) => this.respondAsync("openUntrustedAsync", args, this.answers.openUntrustedAsync);
  public readonly answerSignInAsync: NonNullable<IWebViewHandle["answerSignInAsync"]> = (...args) => this.respondAsync("answerSignInAsync", args, this.answers.answerSignInAsync);
  public readonly answerSecurityKeyAsync: IWebViewHandle["answerSecurityKeyAsync"] =
    (...args) => this.respondAsync("answerSecurityKeyAsync", args, this.answers.answerSecurityKeyAsync);
  public readonly getZoomAsync: IWebViewHandle["getZoomAsync"] = (...args) => this.respondAsync("getZoomAsync", args, this.answers.getZoomAsync);
  public readonly setZoomAsync: IWebViewHandle["setZoomAsync"] = (...args) => this.respondAsync("setZoomAsync", args, this.answers.setZoomAsync);
  public readonly setZoomsAsync: IWebViewHandle["setZoomsAsync"] = (...args) => this.respondAsync("setZoomsAsync", args, this.answers.setZoomsAsync);
  public readonly zoomInAsync: IWebViewHandle["zoomInAsync"] = (...args) => this.respondAsync("zoomInAsync", args, this.answers.zoomInAsync);
  public readonly zoomOutAsync: IWebViewHandle["zoomOutAsync"] = (...args) => this.respondAsync("zoomOutAsync", args, this.answers.zoomOutAsync);
  public readonly findAsync: IWebViewHandle["findAsync"] = (...args) => this.respondAsync("findAsync", args, this.answers.findAsync);
  public readonly findNextAsync: IWebViewHandle["findNextAsync"] = (...args) => this.respondAsync("findNextAsync", args, this.answers.findNextAsync);
  public readonly findPreviousAsync: IWebViewHandle["findPreviousAsync"] = (...args) => this.respondAsync("findPreviousAsync", args, this.answers.findPreviousAsync);
  public readonly endFind: IWebViewHandle["endFind"] = (...args) => this.tell("endFind", args, this.answers.endFind);
  public readonly openDeveloperToolsAsync: IWebViewHandle["openDeveloperToolsAsync"] =
    (...args) => this.respondAsync("openDeveloperToolsAsync", args, this.answers.openDeveloperToolsAsync);
  public readonly closeDeveloperToolsAsync: IWebViewHandle["closeDeveloperToolsAsync"] =
    (...args) => this.respondAsync("closeDeveloperToolsAsync", args, this.answers.closeDeveloperToolsAsync);
  public readonly subscribe: IWebViewHandle["subscribe"] = listener => this.listen("subscribe", [listener], this.listeners, listener);
  public readonly watchDismissal: IWebViewHandle["watchDismissal"] = listener => this.listen("watchDismissal", [listener], this.dismissals, listener);
  public readonly watchLink: IWebViewHandle["watchLink"] = listener => this.listen("watchLink", [listener], this.links, listener);
  public readonly sleepAsync: IWebViewHandle["sleepAsync"] = (...args) => this.respondAsync("sleepAsync", args, this.answers.sleepAsync);
  public readonly findAwakeReasonAsync: IWebViewHandle["findAwakeReasonAsync"] = (...args) => this.respondAsync("findAwakeReasonAsync", args, this.answers.findAwakeReasonAsync);
  public readonly close: IWebViewHandle["close"] = (...args) => this.tell("close", args, this.answers.close);

  public get id(): string {
    return this.propertyOf("id", this.answers.id);
  }

  public get pane(): WebViewPane {
    return this.propertyOf("pane", this.answers.pane);
  }

  public get profileKey(): string {
    return this.propertyOf("profileKey", this.answers.profileKey);
  }

  public get anchorName(): string {
    return this.propertyOf("anchorName", this.answers.anchorName);
  }

  public get isClosed(): boolean {
    return this.propertyOf("isClosed", this.answers.isClosed);
  }

  public get isFullScreen(): boolean {
    return this.propertyOf("isFullScreen", this.answers.isFullScreen);
  }

  public get hasDeveloperTools(): boolean {
    return this.propertyOf("hasDeveloperTools", this.answers.hasDeveloperTools);
  }

  public get developerToolsDock(): WebViewToolsDock | null {
    return this.propertyOf("developerToolsDock", this.answers.developerToolsDock);
  }

  public openLayerAsync<T>(load: () => Promise<Type<T>>): Promise<IWebViewLayer<T>> {
    return this.answerOfAsync("openLayerAsync", [load], this.answers.openLayerAsync, t => t<T>(load));
  }

  public raiseEvent(event: WebViewEvent): void {
    this.raise(this.listeners, t => t(event));
  }
}
