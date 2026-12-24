/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewDownloadItem } from "./i-web-view-download-item.js";

export interface IDownloadHost {
  on(event: "will-download", listener: (event: unknown, item: IWebViewDownloadItem) => void): unknown;
}
