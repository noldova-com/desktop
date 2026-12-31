/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewHistoryEntry } from "../interfaces/i-web-view-history-entry.js";
import { WebViewHistory } from "../models/web-view-history.js";
import { WebViewSavedSession } from "../models/web-view-saved-session.js";
import { Resources } from "../resources.js";

export class WebViewLogins {
  public static withoutLogin(address: string): string {
    const url = address.includes(Resources.loginMark) ? URL.parse(address) : null;
    if (Object.isNull(url) || (!Resources.webViewSchemes.includes(url.protocol) && !Resources.webViewSocketSchemes.has(url.protocol)) || url.username.length + url.password.length === 0)
      return address;
    url.username = String.empty;
    url.password = String.empty;
    return url.href;
  }

  public static holdsLogin(address: string): boolean {
    return WebViewLogins.withoutLogin(address) !== address;
  }

  public static hideInWarning(warning: Error): void {
    warning.message = WebViewLogins.hideIn(warning.message);
  }

  public static hideIn(text: string): string {
    return text.includes(Resources.loginMark) ? text.replaceAll(Resources.loginInText, String.empty) : text;
  }

  public static isHeader(name: string, value: unknown): boolean {
    return name.toLowerCase() === Resources.authorizationHeader.toLowerCase() && Object.isString(value) && Resources.loginHeaderValue.test(value);
  }

  public static isHeaderEntry(entry: unknown): boolean {
    if (!Object.isObject(entry))
      return false;
    const name: unknown = Reflect.get(entry, Resources.nameField);
    return Object.isString(name) && WebViewLogins.isHeader(name, Reflect.get(entry, Resources.valueField));
  }

  public static hideHeader(headers: string): string {
    return headers.replaceAll(Resources.loginHeaderLine, String.empty);
  }

  public static carry(asked: string, redirect: string): string {
    const [from, to] = [URL.parse(asked), URL.parse(redirect)];
    if (Object.isNull(from) || Object.isNull(to) || from.origin !== to.origin || from.username.length + from.password.length === 0)
      return redirect;
    to.username = from.username;
    to.password = from.password;
    return to.href;
  }

  public static hideHistory(history: WebViewHistory): WebViewHistory {
    return new WebViewHistory(history.entries.map(t => WebViewLogins.hideEntry(t)), history.index);
  }

  private static hideEntry(entry: IWebViewHistoryEntry): IWebViewHistoryEntry {
    const shown = { ...entry, url: WebViewLogins.withoutLogin(entry.url), title: WebViewLogins.hideIn(entry.title) };
    if (Object.isUndefined(entry.pageState) || !Resources.heldLoginPattern.test(Buffer.from(entry.pageState, Resources.base64Encoding).toString(Resources.latin1Encoding).replaceAll(Resources.nullCharacter, String.empty)))
      return shown;
    return WebViewSavedSession.withState(shown, undefined);
  }
}
