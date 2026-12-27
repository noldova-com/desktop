/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewCookie } from "../interfaces/i-web-view-cookie.js";
import type { IWebViewRequest } from "../interfaces/i-web-view-request.js";
import { Resources } from "../resources.js";
import { WebViewLocalLoad } from "./web-view-local-load.js";
import type { WebViewSentForm } from "./web-view-sent-form.js";

export class WebViewPageLead {
  private readonly origin: string | null;
  private crossesOrigins: boolean = false;
  private hasLeftOrigin: boolean = false;
  private address: URL | null = null;

  public readonly form: WebViewSentForm | null;

  public constructor(origin: string | null, form: WebViewSentForm | null) {
    this.origin = origin;
    this.form = form;
  }

  public get isFromAnotherSite(): boolean {
    return this.crossesOrigins;
  }

  public note(url: string): void {
    if (!URL.canParse(url))
      return;
    const address = WebViewLocalLoad.withoutFragment(url);
    this.crossesOrigins ||= address.origin !== this.origin;
    this.hasLeftOrigin ||= !Object.isNull(this.address) && this.address.origin !== address.origin;
    this.address = address;
  }

  public isAt(url: string): boolean {
    return URL.canParse(url) && this.address?.href === WebViewLocalLoad.withoutFragment(url).href;
  }

  public headersOf(request: IWebViewRequest, headers: Readonly<Record<string, string>>, cookies: readonly IWebViewCookie[]): Record<string, string> {
    const withheld = Resources.safeMethods.has(request.method ?? Resources.getMethod) ? Resources.cookiesOfOwnSite : Resources.cookiesOfOwnSiteAndLinks;
    const sent = Object.entries(headers).flatMap<[string, string]>(([name, value]) => {
      switch (name.toLowerCase()) {
        case Resources.fetchSiteHeader:
          return [[name, this.crossesOrigins ? Resources.crossSite : Resources.sameOrigin]];
        case Resources.originHeader:
          return [[name, this.hasLeftOrigin ? Resources.nullOrigin : this.origin ?? value]];
        case Resources.cookieHeader: {
          const kept = this.crossesOrigins ? WebViewPageLead.keep(value, cookies, withheld) : value;
          return kept.length === 0 ? [] : [[name, kept]];
        }
        default:
          return [[name, value]];
      }
    });
    return Object.fromEntries(sent);
  }

  private static keep(header: string, cookies: readonly IWebViewCookie[], withheld: ReadonlySet<string>): string {
    return header.split(Resources.cookieSeparator).filter(t => {
      const known = cookies.filter(({ name }) => name === (t.includes(Resources.cookieValueSeparator) ? t.slice(0, t.indexOf(Resources.cookieValueSeparator)) : String.empty));
      return known.length > 0 && known.every(({ sameSite }) => !withheld.has(sameSite));
    }).join(Resources.cookieSeparator);
  }
}
