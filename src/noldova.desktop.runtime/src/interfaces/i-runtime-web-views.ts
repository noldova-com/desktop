/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewAction, WebViewDataKind, WebViewDownloadPermit, WebViewEvent, WebViewInfo, WebViewNavigation, WebViewPrivacy } from "@noldova/desktop.protocol";

import type { IWebViewFilter } from "./i-web-view-filter.js";
import type { IWebViewKeptEntries } from "./i-web-view-kept-entries.js";
import type { IWebViewRelay } from "./i-web-view-relay.js";

export interface IRuntimeWebViews {
  readonly relay: IWebViewRelay;

  list(): readonly WebViewInfo[];

  navigateAsync(id: string, url: string): Promise<WebViewNavigation>;

  actAsync(id: string, action: WebViewAction): Promise<WebViewNavigation>;

  setAllowedOriginsAsync(id: string, origins: readonly string[], allowPublicNavigation?: boolean, networkSites?: readonly string[]): Promise<void>;

  setControlledAsync(id: string, isControlled: boolean): Promise<void>;

  leaveFullScreenAsync(id: string): Promise<void>;

  setDownloadsAsync(id: string, permit: WebViewDownloadPermit): Promise<void>;

  filter(filter: IWebViewFilter): () => void;

  setFilteredAsync(id: string, isFiltered: boolean): Promise<void>;

  setPrivacyAsync(profileKey: string, privacy: WebViewPrivacy): Promise<void>;

  clearSiteDataAsync(profileKey: string, origin: string): Promise<void>;

  findStoredSitesAsync(profileKey: string, origins: readonly string[]): Promise<readonly string[]>;

  clearProfileAsync(profileKey: string, kinds?: readonly WebViewDataKind[]): Promise<void>;

  removeKeptEntriesAsync(profileKey: string, entries?: IWebViewKeptEntries): Promise<void>;

  onViewEvent(listener: (event: WebViewEvent) => void): () => void;
}
