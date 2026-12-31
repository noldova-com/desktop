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
  private readonly isOpen: boolean;

  public constructor(isOpen: boolean) {
    this.isOpen = isOpen;
  }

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
    warning.message = warning.message.replaceAll(Resources.loginInText, String.empty);
  }

  public hide(address: string): string {
    return this.isOpen ? WebViewLogins.withoutLogin(address) : address;
  }

  public hideText(text: string): string {
    return this.isOpen ? text.replaceAll(Resources.loginInText, String.empty) : text;
  }

  public carry(asked: string, redirect: string): string {
    const [from, to] = [URL.parse(asked), URL.parse(redirect)];
    if (Object.isNull(from) || Object.isNull(to) || from.origin !== to.origin || from.username.length + from.password.length === 0)
      return redirect;
    to.username = from.username;
    to.password = from.password;
    return to.href;
  }

  public hideIn(values: readonly unknown[]): void {
    if (!this.isOpen)
      return;
    for (const [index, value] of values.entries())
      if (Object.isString(value))
        Reflect.set(values, index, this.hideText(WebViewLogins.withoutLogin(value)));
      else if (Object.isObject(value))
        this.hideFields(value);
  }

  public hideHistory(history: WebViewHistory): WebViewHistory {
    return this.isOpen ? new WebViewHistory(history.entries.map(t => this.hideEntry(t)), history.index) : history;
  }

  private hideFields(value: object): void {
    for (const field of [...Resources.addressFields, ...Resources.pageTextFields]) {
      const text: unknown = Reflect.get(value, field);
      if (!Object.isString(text))
        continue;
      const shown = Resources.addressFields.includes(field) ? WebViewLogins.withoutLogin(text) : this.hideText(text);
      if (shown !== text)
        Reflect.set(value, field, shown);
    }
  }

  private hideEntry(entry: IWebViewHistoryEntry): IWebViewHistoryEntry {
    const shown = { ...entry, url: WebViewLogins.withoutLogin(entry.url), title: this.hideText(entry.title) };
    if (Object.isUndefined(entry.pageState) || !Resources.heldLoginPattern.test(Buffer.from(entry.pageState, Resources.base64Encoding).toString(Resources.latin1Encoding).replaceAll(Resources.nullCharacter, String.empty)))
      return shown;
    return WebViewSavedSession.withState(shown, undefined);
  }
}
