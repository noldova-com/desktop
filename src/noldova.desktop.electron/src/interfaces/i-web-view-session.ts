/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WebViewKeyAccount } from "@noldova/desktop.protocol";

import type { IPreventableEvent } from "./i-preventable-event.js";
import type { ISpellCheckHost } from "./i-spell-check-host.js";
import type { IWebViewCookie } from "./i-web-view-cookie.js";
import type { IWebViewDownloadItem } from "./i-web-view-download-item.js";
import type { IWebViewHeadersAnswer } from "./i-web-view-headers-answer.js";
import type { IWebViewPermissionRequest } from "./i-web-view-permission-request.js";
import type { IWebViewRedirect } from "./i-web-view-redirect.js";
import type { IWebViewRequest } from "./i-web-view-request.js";
import type { IWebViewRequestAnswer } from "./i-web-view-request-answer.js";
import type { IWebViewResponseAnswer } from "./i-web-view-response-answer.js";
import type { IWebViewStorageReader } from "./i-web-view-storage.reader.js";

export interface IWebViewSession extends ISpellCheckHost {
  setPermissionRequestHandler(handler: (contents: { readonly id: number } | null, permission: string, callback: (isGranted: boolean) => void,
    request: IWebViewPermissionRequest) => void): void;
  setPermissionCheckHandler(handler: (contents: { readonly id: number } | null, permission: string, request: IWebViewPermissionRequest) => boolean): void;
  setDevicePermissionHandler(handler: () => boolean): void;
  setDisplayMediaRequestHandler(handler: (webContentsId: number | null, refuse: () => void) => void): void;
  onBeforeRequest(listener: (request: IWebViewRequest, callback: (response: IWebViewRequestAnswer) => void) => void): void;
  readCookiesAsync(url: string): Promise<readonly IWebViewCookie[]>;
  onBeforeSendHeaders(listener: (request: IWebViewRequest, callback: (response: IWebViewHeadersAnswer) => void) => void): void;
  onHeadersReceived(listener: (request: IWebViewRequest, callback: (response: IWebViewResponseAnswer) => void) => void): void;
  onResponseStarted(listener: (response: IWebViewRequest) => void): void;
  onBeforeRedirect(listener: (redirect: IWebViewRedirect) => void): void;
  onRequestEnded?(listener: (webContentsId: number | undefined, requestId: number, isAborted?: boolean, isBlocked?: boolean, error?: string | null) => void): void;
  onKeyAccounts?(listener: (webContentsId: number | null, accounts: readonly WebViewKeyAccount[], choose: (account: string | null) => void, origin?: string) => void): void;
  on(event: "will-download", listener: (event: IPreventableEvent, item: IWebViewDownloadItem, webContentsId: number | null) => void): unknown;
  serveSavedPages?(serve: (request: Request) => Promise<Response>): void;

  prepareWorkers?(readScript: (scope: string) => string | null, noteFailure: () => void): void;
  setUserAgent(userAgent: string): void;
  resolveHostAsync(host: string, isFresh?: boolean): Promise<readonly string[]>;
  refusesUntrustedAsync?(host: string): Promise<boolean>;
  closeConnectionsAsync?(): Promise<void>;
  resolveProxyAsync(url: string): Promise<string>;
  readPinnedIconAsync?(url: string, address: string, signal: AbortSignal): Promise<Uint8Array | null>;
  readIconAsync(url: string, byteLimit: number, signal: AbortSignal): Promise<Uint8Array | null>;
  clearStorageDataAsync(): Promise<void>;
  clearSiteDataAsync(origin: string): Promise<void>;
  clearAnswersAsync(origin: string | null): Promise<void>;
  openStorageReader?(): IWebViewStorageReader;
  locateFolder(): string | null;
}
