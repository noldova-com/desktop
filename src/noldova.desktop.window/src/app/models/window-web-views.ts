/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type WebViewDownload, WebViewDownloadAction, WebViewDownloadRules, WebViewHistoryRules, type WebViewPane, type WebViewSiteApp, type WebViewSitePermission } from "@noldova/desktop.protocol";

import { WebViewClosedException } from "../exceptions/web-view-closed.exception.js";
import type { IWebViewDownloadsHost } from "../interfaces/i-web-view-downloads-host.js";
import type { IOwnedWebView } from "../interfaces/i-owned-web-view.js";
import type { IWebViewHandle } from "../interfaces/i-web-view-handle.js";
import type { IWebViewOpenOptions } from "../interfaces/i-web-view-open-options.js";
import type { IWindowWebViews } from "../interfaces/i-window-web-views.js";

export class WindowWebViews implements IWindowWebViews {
  private readonly moduleId: string;
  private readonly host: IWebViewDownloadsHost;
  private readonly open: (pane: WebViewPane, profileKey: string, name: string | null, downloads: WebViewDownloadRules, history: WebViewHistoryRules,
    allowsDeveloperTools: boolean) => Promise<IOwnedWebView>;
  private readonly handles: Set<IOwnedWebView> = new Set();
  private readonly releases: Set<() => void> = new Set();
  private isWithdrawn: boolean = false;

  public constructor(moduleId: string, host: IWebViewDownloadsHost,
    open: (pane: WebViewPane, profileKey: string, name: string | null, downloads: WebViewDownloadRules, history: WebViewHistoryRules,
      allowsDeveloperTools: boolean) => Promise<IOwnedWebView>) {
    this.moduleId = moduleId;
    this.host = host;
    this.open = open;
  }

  public async openAsync(pane: WebViewPane, profileKey: string, options?: IWebViewOpenOptions): Promise<IWebViewHandle> {
    const downloads = new WebViewDownloadRules(options?.downloads, options?.downloadsWait, options?.downloadsNeedPermit);
    const history = new WebViewHistoryRules(options?.sessionKey, options?.keepsFormText, options?.historyOf, options?.startsFresh,
      options?.keepsClosedHistory);
    const handle = await this.open(pane, profileKey, options?.name ?? null, downloads, history, options?.developerTools ?? false);
    if (this.isWithdrawn) {
      handle.withdraw();
      throw new WebViewClosedException();
    }
    for (const kept of [...this.handles].filter(t => t.isClosed))
      this.handles.delete(kept);
    this.handles.add(handle);
    return handle;
  }

  public onDownload(listener: (download: WebViewDownload) => void): () => void {
    if (this.isWithdrawn)
      return () => undefined;
    const stop = this.host.onWebViewDownload(this.moduleId, listener);
    const release = (): void => {
      if (this.releases.delete(release))
        stop();
    };
    this.releases.add(release);
    return release;
  }

  public async downloadsAsync(): Promise<readonly WebViewDownload[]> {
    return this.isWithdrawn ? [] : await this.host.readWebViewDownloadsAsync(this.moduleId);
  }

  public allowDownloadAsync(id: string): Promise<boolean> {
    return this.actAsync(id, WebViewDownloadAction.Allow);
  }

  public pauseDownloadAsync(id: string): Promise<boolean> {
    return this.actAsync(id, WebViewDownloadAction.Pause);
  }

  public resumeDownloadAsync(id: string): Promise<boolean> {
    return this.actAsync(id, WebViewDownloadAction.Resume);
  }

  public cancelDownloadAsync(id: string): Promise<boolean> {
    return this.actAsync(id, WebViewDownloadAction.Cancel);
  }

  public openDownloadAsync(id: string): Promise<boolean> {
    return this.actAsync(id, WebViewDownloadAction.Open);
  }

  public showDownloadAsync(id: string): Promise<boolean> {
    return this.actAsync(id, WebViewDownloadAction.ShowInFolder);
  }

  public removeDownloadAsync(id: string): Promise<boolean> {
    return this.actAsync(id, WebViewDownloadAction.Remove);
  }

  public async permissionsAsync(profileKey: string): Promise<readonly WebViewSitePermission[]> {
    return this.isWithdrawn ? [] : await this.host.readWebViewPermissionsAsync(this.moduleId, profileKey);
  }

  public async setPermissionAsync(profileKey: string, choice: WebViewSitePermission): Promise<boolean> {
    return !this.isWithdrawn && await this.host.setWebViewPermissionAsync(this.moduleId, profileKey, choice);
  }

  public async clearPermissionsAsync(profileKey: string, origin?: string): Promise<boolean> {
    return !this.isWithdrawn && await this.host.clearWebViewPermissionsAsync(this.moduleId, profileKey, origin ?? null);
  }

  public async appLinksAsync(profileKey: string): Promise<readonly WebViewSiteApp[]> {
    return this.isWithdrawn ? [] : await this.host.readWebViewAppLinksAsync(this.moduleId, profileKey);
  }

  public async setAppLinkAsync(profileKey: string, choice: WebViewSiteApp): Promise<boolean> {
    return !this.isWithdrawn && await this.host.setWebViewAppLinkAsync(this.moduleId, profileKey, choice);
  }

  public withdraw(): void {
    this.isWithdrawn = true;
    for (const release of [...this.releases])
      release();
    for (const handle of [...this.handles].filter(t => !t.isClosed))
      handle.withdraw();
    this.handles.clear();
  }

  private async actAsync(id: string, action: WebViewDownloadAction): Promise<boolean> {
    return !this.isWithdrawn && await this.host.actOnWebViewDownloadAsync(this.moduleId, id, action);
  }
}
