/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { JsonObject, JsonValue } from "@noldova/context.json";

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
        Reflect.set(values, index, WebViewLogins.cleanText(value));
      else if (Array.isArray(value))
        this.hideIn(value);
      else if (Object.isObject(value))
        this.hideFields(value);
  }

  public hideObject(value: JsonObject): JsonObject {
    return this.isOpen ? WebViewLogins.cleanObject(value) : value;
  }

  public hideHistory(history: WebViewHistory): WebViewHistory {
    return this.isOpen ? new WebViewHistory(history.entries.map(t => this.hideEntry(t)), history.index) : history;
  }

  private static cleanObject(value: JsonObject): JsonObject {
    return Object.fromEntries(Object.entries(value).filter(([name, item]) => !WebViewLogins.isLoginHeader(name, item))
      .map(([name, item]) => [name, name === Resources.requestHeadersTextField && Object.isString(item) ? item.replaceAll(Resources.loginHeaderLine, String.empty) : WebViewLogins.cleanValue(item)]));
  }

  private static cleanValue(value: JsonValue): JsonValue {
    if (Object.isString(value))
      return WebViewLogins.cleanText(value);
    if (!Object.isObject(value))
      return value;
    return WebViewLogins.isList(value) ? value.map(t => WebViewLogins.cleanValue(t)) : WebViewLogins.cleanObject(value);
  }

  private static cleanText(text: string): string {
    return text.includes(Resources.loginMark) ? WebViewLogins.withoutLogin(text).replaceAll(Resources.loginInText, String.empty) : text;
  }

  private static isList(value: JsonObject | readonly JsonValue[]): value is readonly JsonValue[] {
    return Array.isArray(value);
  }

  private static isLoginHeader(name: string, value: JsonValue): boolean {
    return name.toLowerCase() === Resources.authorizationHeader.toLowerCase() && Object.isString(value) && Resources.loginHeaderValue.test(value);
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
