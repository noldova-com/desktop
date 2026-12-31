/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewDownload } from "@noldova/desktop.protocol";
import { Fake } from "@noldova/desktop.protocol/testing";

import type { IWindowWebViews } from "../../app/interfaces/i-window-web-views.js";

export class FakeWindowWebViews extends Fake<IWindowWebViews> implements IWindowWebViews {
  private readonly downloadListeners: Set<(download: WebViewDownload) => void> = new Set();

  public readonly openAsync: IWindowWebViews["openAsync"] = (...args) => this.respondAsync("openAsync", args, this.answers.openAsync);
  public readonly onDownload: IWindowWebViews["onDownload"] = listener => this.listen("onDownload", [listener], this.downloadListeners, listener);
  public readonly downloadsAsync: IWindowWebViews["downloadsAsync"] = (...args) => this.respondAsync("downloadsAsync", args, this.answers.downloadsAsync);
  public readonly allowDownloadAsync: IWindowWebViews["allowDownloadAsync"] =
    (...args) => this.respondAsync("allowDownloadAsync", args, this.answers.allowDownloadAsync);
  public readonly pauseDownloadAsync: IWindowWebViews["pauseDownloadAsync"] =
    (...args) => this.respondAsync("pauseDownloadAsync", args, this.answers.pauseDownloadAsync);
  public readonly resumeDownloadAsync: IWindowWebViews["resumeDownloadAsync"] =
    (...args) => this.respondAsync("resumeDownloadAsync", args, this.answers.resumeDownloadAsync);
  public readonly cancelDownloadAsync: IWindowWebViews["cancelDownloadAsync"] =
    (...args) => this.respondAsync("cancelDownloadAsync", args, this.answers.cancelDownloadAsync);
  public readonly openDownloadAsync: IWindowWebViews["openDownloadAsync"] =
    (...args) => this.respondAsync("openDownloadAsync", args, this.answers.openDownloadAsync);
  public readonly showDownloadAsync: IWindowWebViews["showDownloadAsync"] =
    (...args) => this.respondAsync("showDownloadAsync", args, this.answers.showDownloadAsync);
  public readonly removeDownloadAsync: IWindowWebViews["removeDownloadAsync"] =
    (...args) => this.respondAsync("removeDownloadAsync", args, this.answers.removeDownloadAsync);
  public readonly permissionsAsync: IWindowWebViews["permissionsAsync"] =
    (...args) => this.respondAsync("permissionsAsync", args, this.answers.permissionsAsync);
  public readonly setPermissionAsync: IWindowWebViews["setPermissionAsync"] =
    (...args) => this.respondAsync("setPermissionAsync", args, this.answers.setPermissionAsync);
  public readonly clearPermissionsAsync: IWindowWebViews["clearPermissionsAsync"] =
    (...args) => this.respondAsync("clearPermissionsAsync", args, this.answers.clearPermissionsAsync);
  public readonly appLinksAsync: NonNullable<IWindowWebViews["appLinksAsync"]> = (...args) => this.respondAsync("appLinksAsync", args, this.answers.appLinksAsync);
  public readonly setAppLinkAsync: NonNullable<IWindowWebViews["setAppLinkAsync"]> = (...args) => this.respondAsync("setAppLinkAsync", args, this.answers.setAppLinkAsync);

  public raiseDownload(download: WebViewDownload): void {
    this.raiseIsolated(this.downloadListeners, t => t(download));
  }
}
