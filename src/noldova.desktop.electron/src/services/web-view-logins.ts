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
  private readonly kept: Map<string, string> = new Map();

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

  public keep(address: string, isLed: boolean = true): string {
    const shown = this.hide(address);
    if (shown !== address || !isLed)
      this.kept.delete(shown);
    if (shown === address)
      return address;
    this.kept.set(shown, address);
    for (const oldest of [...this.kept.keys()].slice(0, -Resources.keptLogins))
      this.kept.delete(oldest);
    return shown;
  }

  public reveal(shown: string): string {
    return this.kept.get(shown) ?? shown;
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
        Reflect.set(values, index, WebViewLogins.withoutLogin(value));
      else if (Object.isObject(value))
        this.hideFields(value);
  }

  public hideHistory(history: WebViewHistory): WebViewHistory {
    return this.isOpen ? new WebViewHistory(history.entries.map(t => this.hideEntry(t)), history.index) : history;
  }

  public revealHistory(history: WebViewHistory): WebViewHistory {
    return new WebViewHistory(history.entries.map((t, i) => i === history.index && Object.isUndefined(t.pageState) ? { ...t, url: this.reveal(t.url) } : t), history.index);
  }

  public clear(): void {
    this.kept.clear();
  }

  private hideFields(value: object): void {
    for (const field of Resources.addressFields) {
      const address: unknown = Reflect.get(value, field);
      if (!Object.isString(address))
        continue;
      const shown = Resources.followedAddressFields.includes(field) ? this.keep(address) : WebViewLogins.withoutLogin(address);
      if (shown !== address)
        Reflect.set(value, field, shown);
    }
  }

  private hideEntry(entry: IWebViewHistoryEntry): IWebViewHistoryEntry {
    const shown = { ...entry, url: WebViewLogins.withoutLogin(entry.url) };
    if (Object.isUndefined(entry.pageState) || !Resources.heldLoginPattern.test(Buffer.from(entry.pageState, Resources.base64Encoding).toString(Resources.latin1Encoding).replaceAll(Resources.nullCharacter, String.empty)))
      return shown;
    return WebViewSavedSession.withState(shown, undefined);
  }
}
