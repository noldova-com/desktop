/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewMenuParams } from "../interfaces/i-web-view-menu-params.js";
import { Resources } from "../resources.js";

export class WebViewPicture {
  public readonly address: string;
  public readonly referrer: string | null;

  public constructor(address: string, referrer: string | null) {
    this.address = address;
    this.referrer = referrer;
  }

  public static read(params: IWebViewMenuParams): WebViewPicture | null {
    const address = URL.parse(params.srcURL);
    if (params.mediaType !== Resources.pictureMedia || !params.hasImageContents || Object.isNull(address) || !Resources.pictureSchemes.includes(address.protocol))
      return null;
    return new WebViewPicture(params.srcURL, WebViewPicture.findReferrer(address, WebViewPicture.documentOf(params), params.referrerPolicy));
  }

  public static isWholeDocument(params: IWebViewMenuParams): boolean {
    return params.hasImageContents && params.srcURL === WebViewPicture.documentOf(params);
  }

  private static documentOf(params: IWebViewMenuParams): string {
    return params.frameURL.length === 0 ? params.pageURL : params.frameURL;
  }

  private static findReferrer(picture: URL, address: string, policy: unknown): string | null {
    const document = URL.parse(address);
    if (Object.isNull(document) || ![document, picture].every(t => Resources.webViewSchemes.includes(t.protocol)) || policy === Resources.noReferrerPolicy)
      return null;
    const isSameOrigin = document.origin === picture.origin;
    const isLeftOut = policy === Resources.sameOriginReferrerPolicy || (document.protocol === Resources.secureScheme && picture.protocol !== document.protocol);
    if (!isSameOrigin && isLeftOut)
      return null;
    return isSameOrigin && !Resources.originReferrerPolicies.includes(policy) ? `${document.origin}${document.pathname}${document.search}` : `${document.origin}/`;
  }
}
