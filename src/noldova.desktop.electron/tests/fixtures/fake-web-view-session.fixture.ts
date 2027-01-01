/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewCookie, IWebViewDownloadItem, IWebViewHeadersAnswer, IWebViewPermissionRequest, IWebViewRedirect, IWebViewRequest, IWebViewResponseAnswer, IWebViewSession } from "@noldova/desktop.electron";
import type { IWebViewRequestAnswer } from "../../src/interfaces/i-web-view-request-answer.js";

import { Resources } from "../../src/resources.js";
import { FakePreventableEvent } from "./fake-preventable-event.fixture.js";
import { FakeWebViewStorageReader } from "./fake-web-view-storage-reader.fixture.js";
import { ListenerRegistry } from "./listener-registry.fixture.js";

export class FakeWebViewSession implements IWebViewSession {
  public servePageAsync: (request: Request) => Promise<Response> = () => Promise.reject(new Error("No saved page handler."));
  private readonly listeners: ListenerRegistry = new ListenerRegistry();
  private permissionHandler: ((contents: { readonly id: number } | null, permission: string, callback: (isGranted: boolean) => void,
    request: IWebViewPermissionRequest) => void) | null = null;
  private displayHandler: ((webContentsId: number | null, refuse: () => void) => void) | null = null;
  private requestListener: ((request: IWebViewRequest, callback: (response: IWebViewRequestAnswer) => void) => void) | null = null;
  private headersListener: ((request: IWebViewRequest, callback: (response: IWebViewHeadersAnswer) => void) => void) | null = null;
  private responseListener: ((request: IWebViewRequest, callback: (response: IWebViewResponseAnswer) => void) => void) | null = null;
  private startedListener: ((response: IWebViewRequest) => void) | null = null;
  private redirectListener: ((redirect: IWebViewRedirect) => void) | null = null;
  private endedListener: ((webContentsId: number | undefined, requestId: number, isAborted?: boolean, isBlocked?: boolean, error?: string | null) => void) | null = null;
  public checkHandler: ((contents: { readonly id: number } | null, permission: string, request: IWebViewPermissionRequest) => boolean) | null = null;
  public deviceHandler: (() => boolean) | null = null;
  public readonly userAgents: string[] = [];
  public readWorkerScript: ((scope: string) => string | null) | null = null;
  public failWorkerScript: (() => void) | null = null;
  public readonly addresses: Map<string, readonly string[]> = new Map();
  public readonly lookedUp: string[] = [];
  public readonly cookieReads: string[] = [];
  public cookies: readonly IWebViewCookie[] | null = [];
  public readonly freshLookups: string[] = [];
  public readonly lookups: Map<string, Promise<readonly string[]>> = new Map();
  public readonly strictHosts: Set<string> = new Set();
  public readonly strictChecks: string[] = [];
  public strictHold: Promise<void> = Promise.resolve();
  public readonly proxyRequests: string[] = [];
  public readonly proxies: Map<string, string | Error | Promise<string>> = new Map();
  public readonly iconAddresses: Map<string, string> = new Map();
  public readonly icons: Map<string, Uint8Array | Error> = new Map();
  public readonly iconDispatches: string[] = [];
  public readonly iconResponses: string[] = [];
  public readonly pinnedIconReads: string[] = [];
  public readonly iconReads: string[] = [];
  public readonly iconHolds: Promise<void>[] = [];
  public readonly iconSignals: AbortSignal[] = [];
  public ignoresIconAborts: boolean = false;
  public clears: number = 0;
  public connectionCloses: number = 0;
  public readonly clearedSites: string[] = [];
  public readonly clearedAnswers: string[] = [];
  public readonly storage: FakeWebViewStorageReader = new FakeWebViewStorageReader();
  public folder: string | null = null;
  public readonly spellCalls: string[] = [];
  public isSpellChecking: boolean = true;
  public takesWords: boolean = true;
  public clearFailure: Error | null = null;
  public chooseAccount: Parameters<NonNullable<IWebViewSession["onKeyAccounts"]>>[0] = () => undefined;
  public clearHold: Promise<void> = Promise.resolve();
  public readonly readPinnedIconAsync?: (url: string, address: string, signal: AbortSignal) => Promise<Uint8Array | null>;

  public readonly onRequestEnded?: NonNullable<IWebViewSession["onRequestEnded"]>;

  public constructor(supportsPinning: boolean = true, reportsRequestEnds: boolean = true) {
    if (reportsRequestEnds)
      this.onRequestEnded = listener => {
        this.endedListener = listener;
      };
    if (supportsPinning)
      this.readPinnedIconAsync = (url, address, signal) => {
        this.pinnedIconReads.push(`${url} ${address}`);
        return this.readBytesAsync(url, signal, Resources.faviconByteLimit);
      };
  }

  public onKeyAccounts(listener: Parameters<NonNullable<IWebViewSession["onKeyAccounts"]>>[0]): void {
    this.chooseAccount = listener;
  }

  public serveSavedPages(serve: (request: Request) => Promise<Response>): void {
    this.servePageAsync = serve;
  }

  public setPermissionRequestHandler(handler: (contents: { readonly id: number } | null, permission: string, callback: (isGranted: boolean) => void,
    request: IWebViewPermissionRequest) => void): void {
    this.permissionHandler = handler;
  }

  public setPermissionCheckHandler(handler: (contents: { readonly id: number } | null, permission: string, request: IWebViewPermissionRequest) => boolean): void {
    this.checkHandler = handler;
  }

  public setDevicePermissionHandler(handler: () => boolean): void {
    this.deviceHandler = handler;
  }

  public setDisplayMediaRequestHandler(handler: (webContentsId: number | null, refuse: () => void) => void): void {
    this.displayHandler = handler;
  }

  public onBeforeRequest(listener: (request: IWebViewRequest, callback: (response: IWebViewRequestAnswer) => void) => void): void {
    this.requestListener = listener;
  }

  public readCookiesAsync(url: string): Promise<readonly IWebViewCookie[]> {
    this.cookieReads.push(url);
    return Object.isNull(this.cookies) ? Promise.reject(new Error("The cookies can't be read.")) : Promise.resolve(this.cookies);
  }

  public onBeforeSendHeaders(listener: (request: IWebViewRequest, callback: (response: IWebViewHeadersAnswer) => void) => void): void {
    this.headersListener = listener;
  }

  public onHeadersReceived(listener: (request: IWebViewRequest, callback: (response: IWebViewResponseAnswer) => void) => void): void {
    this.responseListener = listener;
  }

  public onResponseStarted(listener: (response: IWebViewRequest) => void): void {
    this.startedListener = listener;
  }

  public onBeforeRedirect(listener: (redirect: IWebViewRedirect) => void): void {
    this.redirectListener = listener;
  }

  public endRequest(webContentsId: number | undefined, requestId: number, isAborted?: boolean, isBlocked?: boolean, error?: string | null): void {
    this.endedListener?.(webContentsId, requestId, isAborted, isBlocked, error);
  }

  public setSpellCheckerEnabled(isEnabled: boolean): void {
    this.spellCalls.push(`enabled ${isEnabled}`);
    this.isSpellChecking = isEnabled;
  }

  public setSpellCheckerLanguages(languages: string[]): void {
    this.spellCalls.push(`languages ${languages.join(",")}`);
    this.isSpellChecking = languages.length > 0;
  }

  public setSpellCheckerDictionaryDownloadURL(url: string): void {
    this.spellCalls.push(`url ${url}`);
  }

  public addWordToSpellCheckerDictionary(word: string): boolean {
    this.spellCalls.push(`add ${word}`);
    return this.takesWords;
  }

  public on(event: string, listener: (...values: never[]) => void): this {
    this.listeners.add(event, listener);
    return this;
  }

  public prepareWorkers(readScript: (scope: string) => string | null, noteFailure: () => void): void {
    this.readWorkerScript = readScript;
    this.failWorkerScript = noteFailure;
  }

  public setUserAgent(userAgent: string): void {
    this.userAgents.push(userAgent);
  }

  public resolveHostAsync(host: string, isFresh: boolean = false): Promise<readonly string[]> {
    this.lookedUp.push(host);
    if (isFresh)
      this.freshLookups.push(host);
    const held = this.lookups.get(host);
    if (!Object.isUndefined(held))
      return held;
    const addresses = this.addresses.get(host);
    return Object.isUndefined(addresses) ? Promise.reject(new Error("ERR_NAME_NOT_RESOLVED")) : Promise.resolve(addresses);
  }

  public async refusesUntrustedAsync(host: string): Promise<boolean> {
    this.strictChecks.push(host);
    await this.strictHold;
    return this.strictHosts.has(host);
  }

  public closeConnectionsAsync(): Promise<void> {
    this.connectionCloses += 1;
    return this.finishClearAsync();
  }

  public resolveProxyAsync(url: string): Promise<string> {
    this.proxyRequests.push(url);
    const proxy = this.proxies.get(new URL(url).hostname) ?? "DIRECT";
    return proxy instanceof Error ? Promise.reject(proxy) : Promise.resolve(proxy);
  }

  public async readIconAsync(url: string, byteLimit: number, signal: AbortSignal): Promise<Uint8Array | null> {
    const request: IWebViewRequest = { id: -1 - this.iconReads.length, url, resourceType: "other" };
    const ip = this.iconAddresses.get(url);
    const sent = await this.requestAsync(request);
    if (sent)
      this.iconDispatches.push(url);
    const isAllowed = sent && (Object.isUndefined(ip) || await this.receiveAsync({ ...request, ip }));
    if (isAllowed)
      this.iconResponses.push(url);
    this.iconReads.push(`${url} ${isAllowed ? "allowed" : "refused"}`);
    if (!isAllowed)
      throw new Error("net::ERR_BLOCKED_BY_CLIENT");
    return this.readBytesAsync(url, signal, byteLimit);
  }

  public clearStorageDataAsync(): Promise<void> {
    this.clears += 1;
    return this.finishClearAsync();
  }

  public clearSiteDataAsync(origin: string): Promise<void> {
    this.clearedSites.push(origin);
    return this.finishClearAsync();
  }

  public clearAnswersAsync(origin: string | null): Promise<void> {
    this.clearedAnswers.push(origin ?? "every site");
    return this.finishClearAsync();
  }

  public openStorageReader?: () => FakeWebViewStorageReader = () => this.storage;

  public locateFolder(): string | null {
    return this.folder;
  }

  public answerRequestAsync(request: IWebViewRequest): Promise<IWebViewRequestAnswer> {
    return new Promise(resolve => this.requestListener?.(request, resolve));
  }

  public requestAsync(request: IWebViewRequest): Promise<boolean> {
    return new Promise<boolean>(resolve => {
      if (Object.isNull(this.requestListener))
        resolve(false);
      else
        this.requestListener(request, t => resolve(!t.cancel));
    });
  }

  public receiveAsync(request: IWebViewRequest): Promise<boolean> {
    return new Promise<boolean>(resolve => {
      if (Object.isNull(this.responseListener))
        resolve(false);
      else
        this.responseListener(request, t => resolve(!t.cancel));
    });
  }

  public answerResponseAsync(request: IWebViewRequest): Promise<IWebViewResponseAnswer> {
    return new Promise(resolve => this.responseListener?.(request, resolve));
  }

  public async sendHeadersAsync(request: IWebViewRequest): Promise<boolean> {
    return (await this.answerHeadersAsync(request))?.cancel === false;
  }

  public answerHeadersAsync(request: IWebViewRequest): Promise<IWebViewHeadersAnswer | null> {
    return new Promise(resolve => {
      if (Object.isNull(this.headersListener))
        resolve(null);
      else
        this.headersListener(request, resolve);
    });
  }

  public startResponse(response: IWebViewRequest): void {
    this.startedListener?.(response);
  }

  public redirect(redirect: IWebViewRedirect): void {
    this.redirectListener?.(redirect);
  }

  public askPermission(contentsId: number | null, permission: string, request: IWebViewPermissionRequest = { requestingUrl: "https://example.com/", isMainFrame: true }): boolean {
    let isGranted = true;
    this.permissionHandler?.(Object.isNull(contentsId) ? null : { id: contentsId }, permission, t => {
      isGranted = t;
    }, request);
    return isGranted;
  }

  public askPermissionAsync(contentsId: number, permission: string, request: IWebViewPermissionRequest = { requestingUrl: "https://example.com/", isMainFrame: true }): Promise<boolean> {
    return new Promise(resolve => this.permissionHandler?.({ id: contentsId }, permission, resolve, request));
  }

  public askDisplayMedia(contentsId: number | null): boolean {
    let isRefused = false;
    this.displayHandler?.(contentsId, () => {
      isRefused = true;
    });
    return isRefused;
  }

  public download(item: IWebViewDownloadItem, contentsId: number | null): boolean {
    const event = new FakePreventableEvent();
    this.listeners.emit("will-download", event, item, contentsId);
    return event.isPrevented;
  }

  private async readBytesAsync(url: string, signal: AbortSignal, byteLimit: number): Promise<Uint8Array | null> {
    this.iconSignals.push(signal);
    const aborted = new Promise<void>((_resolve, reject) => {
      if (this.ignoresIconAborts)
        return;
      if (signal.aborted)
        reject(new Error("The read was aborted."));
      signal.addEventListener("abort", () => reject(new Error("The read was aborted.")), { once: true });
    });
    await Promise.race([this.iconHolds.shift(), aborted]);
    const icon = this.icons.get(url);
    if (icon instanceof Error)
      throw icon;
    return Object.isUndefined(icon) || icon.length > byteLimit ? null : icon;
  }

  private async finishClearAsync(): Promise<void> {
    await this.clearHold;
    if (!Object.isNull(this.clearFailure))
      throw this.clearFailure;
  }
}
