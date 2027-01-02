/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Type } from "@angular/core";
import type { WebViewDownloads, WebViewEvent, WebViewNavigation, WebViewPane, WebViewPermissionAnswer, WebViewSleepAnswer, WebViewToolsDock, WebViewZooms } from "@noldova/desktop.protocol";

import type { WebViewDismissal } from "../enums/web-view-dismissal.js";
import type { IBrowserFile } from "./i-browser-file.js";
import type { IWebViewFindOptions } from "./i-web-view-find-options.js";
import type { IWebViewFound } from "./i-web-view-found.js";
import type { IWebViewLink } from "./i-web-view-link.js";
import type { IWebViewLayer } from "./i-web-view-layer.js";
import type { IWebViewNavigateOptions } from "./i-web-view-navigate-options.js";

export interface IWebViewHandle {
  readonly id: string;
  readonly pane: WebViewPane;
  readonly profileKey: string;
  readonly anchorName: string;
  readonly isClosed: boolean;
  readonly isFullScreen: boolean;
  readonly hasDeveloperTools: boolean;
  readonly developerToolsDock?: WebViewToolsDock | null;

  mount(host: HTMLElement): void;
  show(): void;
  hide(): void;
  openLayerAsync<T>(load: () => Promise<Type<T>>): Promise<IWebViewLayer<T>>;
  navigateAsync(url: string, options?: IWebViewNavigateOptions): Promise<WebViewNavigation>;
  goBackAsync(): Promise<WebViewNavigation>;
  goForwardAsync(): Promise<WebViewNavigation>;
  chooseBrowserFileAsync?(): Promise<IBrowserFile | null>;
  reloadAsync(): Promise<WebViewNavigation>;
  stopAsync(): Promise<WebViewNavigation>;
  leaveFullScreenAsync(): Promise<void>;
  setDownloadsAsync(choice: WebViewDownloads): Promise<void>;

  answerPermissionAsync(question: string, answer: WebViewPermissionAnswer): Promise<boolean>;

  answerAppLinkAsync?(question: string, isOpened: boolean): Promise<boolean>;
  setMutedAsync?(isMuted: boolean): Promise<boolean>;
  openUntrustedAsync?(question: string): Promise<boolean>;
  answerSignInAsync?(question: string, name: string | null, password: string | null): Promise<boolean>;
  answerSecurityKeyAsync(request: string, account: string | null): Promise<boolean>;
  getZoomAsync(): Promise<number>;
  setZoomAsync(factor: number): Promise<number>;
  setZoomsAsync(zooms: WebViewZooms): Promise<void>;
  zoomInAsync(): Promise<number>;
  zoomOutAsync(): Promise<number>;
  findAsync(text: string, options?: IWebViewFindOptions): Promise<IWebViewFound>;
  findNextAsync(): Promise<IWebViewFound>;
  findPreviousAsync(): Promise<IWebViewFound>;
  endFind(): void;
  openDeveloperToolsAsync(dock?: WebViewToolsDock): Promise<boolean>;
  closeDeveloperToolsAsync(): Promise<void>;
  subscribe(listener: (event: WebViewEvent) => void): () => void;
  watchDismissal(listener: (reason: WebViewDismissal) => void): () => void;
  watchLink(listener: (link: IWebViewLink | null) => void): () => void;
  sleepAsync(): Promise<WebViewSleepAnswer>;
  findAwakeReasonAsync(): Promise<WebViewSleepAnswer | null>;
  close(): void;
}
