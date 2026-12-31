/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewDownload, WebViewDownloadAction, WebViewSiteApp, WebViewSitePermission } from "@noldova/desktop.protocol";

export interface IWebViewDownloadsHost {
  onWebViewDownload(moduleId: string, listener: (download: WebViewDownload) => void): () => void;

  readWebViewDownloadsAsync(moduleId: string): Promise<readonly WebViewDownload[]>;

  actOnWebViewDownloadAsync(moduleId: string, id: string, action: WebViewDownloadAction): Promise<boolean>;

  readWebViewPermissionsAsync(moduleId: string, profileKey: string): Promise<readonly WebViewSitePermission[]>;

  setWebViewPermissionAsync(moduleId: string, profileKey: string, choice: WebViewSitePermission): Promise<boolean>;

  clearWebViewPermissionsAsync(moduleId: string, profileKey: string, origin: string | null): Promise<boolean>;

  readWebViewAppLinksAsync(moduleId: string, profileKey: string): Promise<readonly WebViewSiteApp[]>;

  setWebViewAppLinkAsync(moduleId: string, profileKey: string, choice: WebViewSiteApp): Promise<boolean>;
}
