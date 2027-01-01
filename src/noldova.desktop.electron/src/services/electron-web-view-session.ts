/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { fileURLToPath } from "node:url";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";
import { WebViewKeyAccount } from "@noldova/desktop.protocol";
import { net, type Session, webContents } from "electron";

import { ProfileNotClearedException } from "../exceptions/profile-not-cleared.exception.js";
import type { IPreventableEvent } from "../interfaces/i-preventable-event.js";
import type { IWebViewCookie } from "../interfaces/i-web-view-cookie.js";
import type { IWebViewDownloadItem } from "../interfaces/i-web-view-download-item.js";
import type { IWebViewHeadersAnswer } from "../interfaces/i-web-view-headers-answer.js";
import type { IWebViewPermissionRequest } from "../interfaces/i-web-view-permission-request.js";
import type { IWebViewRedirect } from "../interfaces/i-web-view-redirect.js";
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import type { IWebViewRequestAnswer } from "../interfaces/i-web-view-request-answer.js";
import type { IWebViewResponseAnswer } from "../interfaces/i-web-view-response-answer.js";
import type { IWebViewSession } from "../interfaces/i-web-view-session.js";
import type { IWebViewStorageReader } from "../interfaces/i-web-view-storage.reader.js";
import { ResponseBody } from "../models/response-body.js";
import { WebViewDownloadSource } from "../models/web-view-download-source.js";
import { Resources } from "../resources.js";
import { ElectronWebViewStoragePage } from "./electron-web-view-storage-page.js";
import { FaviconFetch } from "./favicon-fetch.js";
import type { WebViewEngineGate } from "./web-view-engine-gate.js";
import { WebViewLogins } from "./web-view-logins.js";
import { WebViewStorageReader } from "./web-view-storage.reader.js";

export class ElectronWebViewSession implements IWebViewSession {
  private readonly profile: Session;
  private readonly gate: WebViewEngineGate;
  private readonly strictChecks: Set<string> = new Set();

  public constructor(profile: Session, gate: WebViewEngineGate) {
    this.profile = profile;
    this.gate = gate;
  }

  public setPermissionRequestHandler(handler: (contents: { readonly id: number } | null, permission: string, callback: (isGranted: boolean) => void,
    request: IWebViewPermissionRequest) => void): void {
    this.profile.setPermissionRequestHandler((contents, permission, callback, request) => {
      handler(contents, permission, callback, request);
    });
  }

  public setPermissionCheckHandler(handler: (contents: { readonly id: number } | null, permission: string, request: IWebViewPermissionRequest) => boolean): void {
    this.profile.setPermissionCheckHandler((contents, permission, origin, { requestingUrl = origin, isMainFrame, mediaType }) =>
      handler(contents, permission, { requestingUrl, isMainFrame, mediaTypes: Object.isUndefined(mediaType) ? [] : [mediaType] }));
  }

  public setDevicePermissionHandler(handler: () => boolean): void {
    this.profile.setDevicePermissionHandler(handler);
  }

  public setDisplayMediaRequestHandler(handler: (webContentsId: number | null, refuse: () => void) => void): void {
    this.profile.setDisplayMediaRequestHandler((request, callback) =>
      handler(Object.isNull(request.frame) ? null : webContents.fromFrame(request.frame)?.id ?? null, () => callback({})));
  }

  public onBeforeRequest(listener: (request: IWebViewRequest, callback: (response: IWebViewRequestAnswer) => void) => void): void {
    this.profile.webRequest.onBeforeRequest((details, callback) => {
      if (this.strictChecks.has(details.url)) {
        callback({});
        return;
      }
      const asked = details.url;
      const shown = this.gate.guard(details);
      listener(shown, answer => callback(shown.url === asked || Object.isUndefined(answer.redirectURL) ? answer : { ...answer, redirectURL: WebViewLogins.carry(asked, answer.redirectURL) }));
    });
  }

  public onBeforeSendHeaders(listener: (request: IWebViewRequest, callback: (response: IWebViewHeadersAnswer) => void) => void): void {
    this.profile.webRequest.onBeforeSendHeaders((details, callback) => {
      if (this.strictChecks.has(details.url)) {
        callback({ cancel: true });
        return;
      }
      listener(details, callback);
    });
  }

  public onHeadersReceived(listener: (request: IWebViewRequest, callback: (response: IWebViewResponseAnswer) => void) => void): void {
    this.profile.webRequest.onHeadersReceived((details, callback) => {
      if (this.strictChecks.has(details.url)) {
        callback({});
        return;
      }
      listener(details, callback);
    });
  }

  public onResponseStarted(listener: (response: IWebViewRequest) => void): void {
    this.profile.webRequest.onResponseStarted(details => {
      if (!this.strictChecks.has(details.url))
        listener(details);
    });
  }

  public onBeforeRedirect(listener: (redirect: IWebViewRedirect) => void): void {
    this.profile.webRequest.onBeforeRedirect(details => {
      if (!this.strictChecks.has(details.url))
        listener(details);
    });
  }

  public onRequestEnded(listener: (webContentsId: number | undefined, requestId: number, isAborted: boolean, isBlocked: boolean, error: string | null) => void): void {
    this.profile.webRequest.onCompleted(details => listener(details.webContentsId, details.id, false, false, null));
    this.profile.webRequest.onErrorOccurred(details => listener(details.webContentsId, details.id, details.error === Resources.abortedRequestError,
      details.error === Resources.blockedRequestError, details.error));
  }

  public onKeyAccounts(listener: (webContentsId: number | null, accounts: readonly WebViewKeyAccount[], choose: (account: string | null) => void, origin?: string) => void): void {
    this.profile.on(Resources.selectWebAuthnAccountEvent, (_event, { accounts, frame }, choose) => listener(
      Object.isNull(frame) ? null : webContents.fromFrame(frame)?.id ?? null,
      accounts.map(t => new WebViewKeyAccount(t.credentialId, (t.name ?? t.displayName ?? String.empty).slice(0, Resources.keyAccountNameLimit))), choose, frame?.origin));
  }

  public on(event: "will-download", listener: (event: IPreventableEvent, item: IWebViewDownloadItem, webContentsId: number | null) => void): unknown {
    return this.profile.on(event, (download, item, contents) => {
      listener(download, item, new WebViewDownloadSource(contents).contentsId);
    });
  }

  public serveSavedPages(serve: (request: Request) => Promise<Response>): void {
    this.profile.protocol.handle(Resources.savedPageScheme, serve);
  }

  public prepareWorkers(readScript: (scope: string) => string | null, noteFailure: () => void): void {
    const { serviceWorkers } = this.profile;
    serviceWorkers.on(Resources.workerStatusEvent, ({ runningStatus, versionId }) => {
      const worker = runningStatus === Resources.workerStarting ? serviceWorkers.getWorkerFromVersionID(versionId) : undefined;
      if (Object.isUndefined(worker) || worker.ipc.listenerCount(Resources.workerScriptChannel) > 0)
        return;
      const { scope } = worker;
      worker.ipc.on(Resources.workerScriptChannel, event => {
        event.returnValue = readScript(scope);
      });
      worker.ipc.on(Resources.workerScriptFailedChannel, noteFailure);
    });
    this.profile.registerPreloadScript({ type: Resources.workerPreloadType, filePath: fileURLToPath(new URL(Resources.workerPreloadFile, import.meta.url)) });
  }

  public setUserAgent(userAgent: string): void {
    this.profile.setUserAgent(userAgent);
  }

  public async resolveHostAsync(host: string, isFresh: boolean = false): Promise<readonly string[]> {
    return (await (isFresh ? this.profile.resolveHost(host, { cacheUsage: Resources.freshLookup }) : this.profile.resolveHost(host))).endpoints.map(t => t.address);
  }

  public refusesUntrustedAsync(host: string): Promise<boolean> {
    const address = Resources.formatStrictCheck(host, randomUUID());
    this.strictChecks.add(address);
    return new Promise<boolean>(resolve => {
      const request = net.request({ url: address, session: this.profile, redirect: "manual", credentials: "omit", useSessionCookies: false });
      const end = (isStrict: boolean): void => {
        this.strictChecks.delete(address);
        resolve(isStrict);
      };
      request.on("redirect", () => {
        request.abort();
        end(true);
      });
      request.on("error", error => end(error.message !== Resources.blockedRequestError));
      request.end();
    });
  }

  public async closeConnectionsAsync(): Promise<void> {
    try {
      await this.profile.closeAllConnections();
    }
    catch (error) {
      throw new ProfileNotClearedException(new ExceptionOptions(error));
    }
  }

  public resolveProxyAsync(url: string): Promise<string> {
    return this.profile.resolveProxy(url);
  }

  public readPinnedIconAsync(url: string, address: string, signal: AbortSignal): Promise<Uint8Array | null> {
    return new FaviconFetch(url).readPinnedAsync(address, signal);
  }

  public async readIconAsync(url: string, byteLimit: number, signal: AbortSignal): Promise<Uint8Array | null> {
    const response = await this.profile.fetch(url, { credentials: "omit", redirect: "error", signal });
    if (!response.ok || Object.isNull(response.body)) {
      await ResponseBody.letGoAsync(response);
      return null;
    }
    const reader = response.body.getReader();
    const parts: Uint8Array[] = [];
    let length = 0;
    for (let part = await reader.read(); !part.done; part = await reader.read()) {
      length += part.value.length;
      if (length > byteLimit) {
        await reader.cancel();
        return null;
      }
      parts.push(part.value);
    }
    return Buffer.concat(parts);
  }

  public locateFolder(): string | null {
    return this.profile.storagePath;
  }

  public setSpellCheckerEnabled(isEnabled: boolean): void {
    this.profile.setSpellCheckerEnabled(isEnabled);
  }

  public setSpellCheckerLanguages(languages: string[]): void {
    this.profile.setSpellCheckerLanguages(languages);
  }

  public setSpellCheckerDictionaryDownloadURL(url: string): void {
    this.profile.setSpellCheckerDictionaryDownloadURL(url);
  }

  public addWordToSpellCheckerDictionary(word: string): boolean {
    return this.profile.addWordToSpellCheckerDictionary(word);
  }

  public async clearStorageDataAsync(): Promise<void> {
    try {
      await this.profile.clearStorageData();
      await this.profile.clearAuthCache();
      await this.clearFilesAsync();
    }
    catch (error) {
      throw new ProfileNotClearedException(new ExceptionOptions(error));
    }
  }

  public async clearSiteDataAsync(origin: string): Promise<void> {
    await this.clearOriginAsync(origin, Resources.siteDataTypes);
    try {
      await this.clearCompiledScriptsAsync();
    }
    catch (error) {
      throw new ProfileNotClearedException(new ExceptionOptions(error));
    }
  }

  public async clearAnswersAsync(origin: string | null): Promise<void> {
    if (!Object.isNull(origin)) {
      await this.clearOriginAsync(origin, Resources.answerDataTypes);
      return;
    }
    try {
      await this.clearFilesAsync();
    }
    catch (error) {
      throw new ProfileNotClearedException(new ExceptionOptions(error));
    }
  }

  public async readCookiesAsync(url: string): Promise<readonly IWebViewCookie[]> {
    return (await this.profile.cookies.get({ url })).map(({ name, sameSite }) => ({ name, sameSite }));
  }

  public openStorageReader(): IWebViewStorageReader {
    return new WebViewStorageReader(async () => (await this.profile.cookies.get({})).map(t => t.domain ?? String.empty), () => new ElectronWebViewStoragePage(this.profile));
  }

  private async clearFilesAsync(): Promise<void> {
    await this.profile.clearCache();
    await this.clearCompiledScriptsAsync();
  }

  private clearCompiledScriptsAsync(): Promise<void> {
    return this.profile.clearCodeCaches({ urls: [] });
  }

  private async clearOriginAsync(origin: string, dataTypes: typeof Resources.siteDataTypes): Promise<void> {
    try {
      await this.profile.clearData({ origins: [origin], dataTypes: [...dataTypes] });
    }
    catch (error) {
      throw new ProfileNotClearedException(new ExceptionOptions(error));
    }
  }
}
