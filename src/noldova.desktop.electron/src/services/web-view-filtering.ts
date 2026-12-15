/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { WebViewDocument, type WebViewFilterDeclaration, WebViewRequest, WebViewResourceType } from "@noldova/desktop.protocol";

import type { IWebViewContents } from "../interfaces/i-web-view-contents.js";
import type { IWebViewFilterCaller } from "../interfaces/i-web-view-filter-caller.js";
import type { IWebViewFrame } from "../interfaces/i-web-view-frame.js";
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import { WebViewLoad } from "../models/web-view-load.js";
import { WebViewStyles } from "../models/web-view-styles.js";
import { Resources } from "../resources.js";
import { WebViewPageScript } from "./web-view-page-script.js";

export class WebViewFiltering {
  private readonly view: string;
  private readonly caller: IWebViewFilterCaller;
  private readonly log: (text: string) => void;
  private readonly script: WebViewPageScript;
  private isFiltered: boolean = true;
  private load: WebViewLoad | null = null;
  private styles: WebViewStyles | null = null;

  public readonly declaration: WebViewFilterDeclaration | null;

  public constructor(view: string, declaration: WebViewFilterDeclaration | null, caller: IWebViewFilterCaller, log: (text: string) => void) {
    this.view = view;
    this.declaration = declaration;
    this.caller = caller;
    this.log = log;
    this.script = new WebViewPageScript(view, log);
  }

  public setFiltered(isFiltered: boolean): void {
    this.isFiltered = isFiltered;
  }

  public async allowsAsync(request: IWebViewRequest, readPageAsync: () => Promise<string | null>,
    isFrameShownAsync: (frame: IWebViewFrame) => Promise<boolean>): Promise<boolean> {
    if (!this.isFiltered || this.declaration?.requests !== true || request.resourceType === Resources.mainFrameResource)
      return true;
    const frame = request.frame ?? null;
    const source = request.resourceType === Resources.subFrameResource ? frame?.parent ?? null : frame;
    const [page, isShown] = await Promise.all([readPageAsync(), Object.isNull(source) ? false : isFrameShownAsync(source)]);
    return await this.caller.allowsAsync(new WebViewRequest(this.view, request.url, Resources.webViewResourceTypes.get(request.resourceType) ?? WebViewResourceType.Other,
      WebViewFiltering.originOf(page ?? String.empty), Object.isNull(page) || !isShown ? null : WebViewFiltering.readOrigin(source)));
  }

  public startLoad(request: IWebViewRequest): void {
    if (this.declaration?.inject !== true)
      return;
    const injection = this.isFiltered ? this.caller.readInjectionAsync(new WebViewDocument(this.view, request.url)) : Promise.resolve(null);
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

  public noteNavigation(guest: IWebViewContents): void {
    const styles = this.styles;
    this.styles = null;
    if (!Object.isNull(styles) && WebViewFiltering.originOf(guest.getURL()) === styles.origin)
      void guest.insertUserStylesAsync(styles.text).catch(() => undefined);
  }

  private static originOf(url: string): string {
    return URL.parse(url)?.origin ?? Resources.nullOrigin;
  }

  private static readOrigin(frame: IWebViewFrame | null): string | null {
    try {
      const origin = frame?.origin;
      return Object.isUndefined(origin) || String.isNullOrWhitespace(origin) ? null : origin;
    }
    catch {
      return null;
    }
  }
}
