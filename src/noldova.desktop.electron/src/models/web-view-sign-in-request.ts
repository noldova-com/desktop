/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { ILoginDetails } from "../interfaces/i-login-details.js";
import { Resources } from "../resources.js";

export class WebViewSignInRequest {
  public readonly host: string;
  public readonly address: string;
  public readonly place: string;
  public readonly isProxy: boolean;
  public readonly isPage: boolean;
  public readonly isRetry: boolean;

  public constructor(host: string, address: string, place: string, isProxy: boolean, isPage: boolean, isRetry: boolean) {
    this.host = host;
    this.address = address;
    this.place = place;
    this.isProxy = isProxy;
    this.isPage = isPage;
    this.isRetry = isRetry;
  }

  public static read(details: ILoginDetails, info: unknown): WebViewSignInRequest | null {
    const address = WebViewSignInRequest.cleanAddress(details.url);
    const url = Object.isNull(address) ? null : URL.parse(address);
    if (Object.isNull(address) || Object.isNull(url) || !Resources.webViewSchemes.includes(url.protocol) || !Object.isObject(info))
      return null;
    const isProxy = Reflect.get(info, Resources.isProxyField) === true;
    const place = JSON.stringify([String(Reflect.get(info, Resources.schemeField)), String(Reflect.get(info, Resources.realmField))]);
    return new WebViewSignInRequest(isProxy ? `${String(Reflect.get(info, Resources.hostField))}:${String(Reflect.get(info, Resources.portField))}` : url.host, address,
      place, isProxy, details.isMainFrame === true && details.isRequestForNavigation === true, details.firstAuthAttempt === false);
  }

  public get origin(): string {
    return new URL(this.address).origin;
  }

  public isFor(address: string): boolean {
    return this.address === WebViewSignInRequest.cleanAddress(address);
  }

  public isSecure(isTrusted: boolean): boolean {
    return !this.isProxy && isTrusted && new URL(this.address).protocol === Resources.secureScheme;
  }

  public isSameAsker(other: WebViewSignInRequest): boolean {
    return this.isProxy === other.isProxy && this.host === other.host && (this.isProxy || this.origin === other.origin);
  }

  public isSamePlace(other: WebViewSignInRequest): boolean {
    return this.isSameAsker(other) && this.place === other.place;
  }

  private static cleanAddress(address: string): string | null {
    const url = URL.parse(address);
    if (Object.isNull(url))
      return null;
    url.username = String.empty;
    url.password = String.empty;
    url.hash = String.empty;
    return url.href;
  }
}
