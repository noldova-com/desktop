/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewDownload, WebViewDownloadAction } from "@noldova/desktop.protocol";

export interface IWebViewDownloadsHost {
  onWebViewDownload(moduleId: string, listener: (download: WebViewDownload) => void): () => void;

  readWebViewDownloadsAsync(moduleId: string): Promise<readonly WebViewDownload[]>;

  actOnWebViewDownloadAsync(moduleId: string, id: string, action: WebViewDownloadAction): Promise<boolean>;
}
