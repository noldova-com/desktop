/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { WebViewCutAddress, WebViewDocument, type WebViewFilterDeclaration, WebViewRequest, WebViewResourceType, WebViewVerdict } from "@noldova/desktop.protocol";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { IWebViewFilterCaller } from "../interfaces/i-web-view-filter-caller.js";
import type { IWebViewFrame } from "../interfaces/i-web-view-frame.js";
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import type { IWebViewRequestAnswer } from "../interfaces/i-web-view-request-answer.js";
import { WebViewLoad } from "../models/web-view-load.js";
import { WebViewStyles } from "../models/web-view-styles.js";
import { Resources } from "../resources.js";
import { WebViewFrameValues } from "./web-view-frame-values.js";
import { WebViewPageScript } from "./web-view-page-script.js";

export class WebViewFiltering {
  private readonly view: string;
  private readonly caller: IWebViewFilterCaller;
  private readonly log: (text: string) => void;
  private readonly isPopUp: boolean;
  private readonly script: WebViewPageScript;
  private readonly cuts: Map<number, Set<string>> = new Map();
  private isOn: boolean = true;
  private load: WebViewLoad | null = null;
  private styles: WebViewStyles | null = null;

  public readonly declaration: WebViewFilterDeclaration | null;

  public constructor(view: string, declaration: WebViewFilterDeclaration | null, caller: IWebViewFilterCaller, log: (text: string) => void, isPopUp: boolean = false) {
    this.view = view;
    this.declaration = declaration;
    this.caller = caller;
    this.log = log;
    this.isPopUp = isPopUp;
    this.script = new WebViewPageScript(view, log);
  }

  public get isFiltered(): boolean {
    return this.isOn;
  }

  public get pageScript(): string | null {
    return this.isOn ? this.script.source : null;
  }

  public setFiltered(isFiltered: boolean): void {
    this.isOn = isFiltered;
  }

  public async judgeAsync(request: IWebViewRequest, readPageAsync: () => Promise<string | null>,
    isFrameShownAsync: (frame: IWebViewFrame) => Promise<boolean>): Promise<IWebViewRequestAnswer> {
    const isPage = request.resourceType === Resources.mainFrameResource;
    const isAsked = isPage ? this.declaration?.pages === true && request.method === Resources.getMethod : this.declaration?.requests === true;
    if (!this.isOn || !isAsked)
      return { cancel: false };
    const cuts = this.trackCuts(request);
    const verdict = await this.caller.judgeAsync(isPage
      ? new WebViewRequest(this.view, request.url, WebViewResourceType.Page, WebViewFiltering.originOf(request.url), null, this.isPopUp)
      : await this.describeAsync(request, readPageAsync, isFrameShownAsync));
    if (verdict instanceof WebViewCutAddress)
      return this.takesCut(request, verdict, cuts) ? { cancel: false, redirectURL: verdict.url } : { cancel: false };
    return { cancel: !isPage && verdict === WebViewVerdict.Block };
  }

  public endRequest(requestId: number): void {
    this.cuts.delete(requestId);
  }

  public endRequests(): void {
    this.cuts.clear();
    this.load = null;
    this.styles = null;
  }

  public startLoad(request: IWebViewRequest): void {
    if (this.declaration?.inject !== true)
      return;
    const injection = this.isOn ? this.caller.readInjectionAsync(new WebViewDocument(this.view, request.url, this.isPopUp)) : Promise.resolve(null);
    this.load = new WebViewLoad(request.id, WebViewFiltering.originOf(request.url), injection.catch((error: unknown) => {
      this.log(Resources.formatWebViewInjectionNotRead(this.view, String(error)));
      return null;
    }));
  }

  public async injectAsync(guest: IWebViewContents, request: IWebViewRequest): Promise<void> {
    const load = this.load;
    if (Object.isNull(load) || load.request !== request.id || Resources.redirectStatuses.includes(request.statusCode ?? 0))
      return;
    const injection = await load.injection;
    if (this.load !== load)
      return;
    this.load = null;
    this.script.drop(guest);
    const styles = injection?.styles ?? null;
    const script = injection?.script ?? null;
    this.styles = Object.isNull(styles) ? null : new WebViewStyles(load.origin, styles);
    if (!Object.isNull(script))
      this.script.add(guest, Resources.formatInjectedScript(load.origin, script));
  }

  public forgetScripts(): void {
    this.script.forget();
  }

  public noteNavigation(guest: IWebViewContents): void {
    const styles = this.styles;
    this.styles = null;
    if (!Object.isNull(styles) && WebViewFiltering.originOf(guest.getURL()) === styles.origin)
      void guest.insertUserStylesAsync(styles.text).catch(() => undefined);
  }

  private async describeAsync(request: IWebViewRequest, readPageAsync: () => Promise<string | null>,
    isFrameShownAsync: (frame: IWebViewFrame) => Promise<boolean>): Promise<WebViewRequest> {
    const frame = request.frame ?? null;
    const source = request.resourceType === Resources.subFrameResource ? WebViewFrameValues.readOne(() => frame?.parent) : frame;
    const workerOrigin = Object.isUndefined(request.webContentsId) && Object.isNull(source) ? request.initiatorOrigin ?? null : null;
    const [page, isShown] = await Promise.all([readPageAsync(), Object.isNull(source) ? false : isFrameShownAsync(source)]);
    return new WebViewRequest(this.view, request.url, Resources.webViewResourceTypes.get(request.resourceType) ?? WebViewResourceType.Other,
      WebViewFiltering.originOf(page ?? String.empty), Object.isNull(page) || !isShown ? workerOrigin : WebViewFiltering.readOrigin(source), this.isPopUp);
  }

  private trackCuts(request: IWebViewRequest): Set<string> | null {
    if (request.method !== Resources.getMethod)
      return null;
    const cuts = this.cuts.get(request.id) ?? new Set();
    this.cuts.set(request.id, cuts);
    return cuts;
  }

  private takesCut(request: IWebViewRequest, cut: WebViewCutAddress, cuts: Set<string> | null): boolean {
    const place = WebViewFiltering.placeOf(request.url);
    if (Object.isNull(cuts) || this.cuts.get(request.id) !== cuts || cuts.has(place) || !cut.isCutOf(request.url))
      return false;
    cuts.add(place);
    return true;
  }

  private static placeOf(url: string): string {
    const { origin, pathname } = new URL(url);
    return `${origin}${pathname}`;
  }

  private static originOf(url: string): string {
    return URL.parse(url)?.origin ?? Resources.nullOrigin;
  }

  private static readOrigin(frame: IWebViewFrame | null): string | null {
    const origin = WebViewFrameValues.readOne(() => frame?.origin);
    return Object.isNull(origin) || String.isNullOrWhitespace(origin) ? null : origin;
  }
}
