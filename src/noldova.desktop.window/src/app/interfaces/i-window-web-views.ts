/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewDownload, WebViewPane, WebViewSiteApp, WebViewSitePermission } from "@noldova/desktop.protocol";

import type { IWebViewHandle } from "./i-web-view-handle.js";
import type { IWebViewOpenOptions } from "./i-web-view-open-options.js";

export interface IWindowWebViews {
  openAsync(pane: WebViewPane, profileKey: string, options?: IWebViewOpenOptions): Promise<IWebViewHandle>;

  onDownload(listener: (download: WebViewDownload) => void): () => void;

  downloadsAsync(): Promise<readonly WebViewDownload[]>;

  allowDownloadAsync(id: string): Promise<boolean>;

  pauseDownloadAsync(id: string): Promise<boolean>;

  resumeDownloadAsync(id: string): Promise<boolean>;

  cancelDownloadAsync(id: string): Promise<boolean>;

  openDownloadAsync(id: string): Promise<boolean>;

  showDownloadAsync(id: string): Promise<boolean>;

  removeDownloadAsync(id: string): Promise<boolean>;

  permissionsAsync(profileKey: string): Promise<readonly WebViewSitePermission[]>;

  setPermissionAsync(profileKey: string, choice: WebViewSitePermission): Promise<boolean>;

  clearPermissionsAsync(profileKey: string, origin?: string): Promise<boolean>;

  appLinksAsync?(profileKey: string): Promise<readonly WebViewSiteApp[]>;

  setAppLinkAsync?(profileKey: string, choice: WebViewSiteApp): Promise<boolean>;
}
