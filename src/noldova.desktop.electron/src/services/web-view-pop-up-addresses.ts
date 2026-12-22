/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import "@noldova/context.core";
import type { JsonObject, JsonValue } from "@noldova/context.json";

import { Resources } from "../resources.js";

export class WebViewPopUpAddresses {
  private readonly addresses: Set<string> = new Set();
  private hasPopUp: boolean = false;
  private isFull: boolean = false;
  private length: number = 0;

  public note(url: string): void {
    this.hasPopUp = true;
    const address = URL.parse(url);
    if (Object.isNull(address) || !Resources.webViewSchemes.includes(address.protocol))
      return;
    this.add(address.href);
    address.hash = String.empty;
    this.add(address.href);
  }

  public clear(): void {
    this.addresses.clear();
    this.hasPopUp = false;
    this.isFull = false;
    this.length = 0;
  }

  public leaveOut(method: string, fields: JsonObject, page: string, mainFrame: string | null): JsonObject | null {
    if (method === Resources.windowOpenEvent)
      return { ...fields, [Resources.urlField]: WebViewPopUpAddresses.originOf(fields[Resources.urlField]) };
    if (!this.hasPopUp)
      return fields;
    if (method === Resources.navigationRequestEvent)
      return !Object.isNull(mainFrame) && fields[Resources.frameIdField] === mainFrame ? fields : null;
    if (Resources.ownNavigationEvents.includes(method))
      return fields;
    return WebViewPopUpAddresses.measure(fields) > Resources.popUpEventTextLimit || this.names(fields, page) ? null : WebViewPopUpAddresses.cut(fields, page);
  }

  private add(address: string): void {
    if (this.addresses.has(address))
      return;
    if (this.addresses.size >= Resources.popUpAddressLimit || this.length + address.length > Resources.popUpAddressTextLimit) {
      this.isFull = true;
      return;
    }
    this.addresses.add(address);
    this.length += address.length;
  }

  private names(value: JsonValue, page: string): boolean {
    if (Object.isString(value))
      return this.isFull ? value !== page && Resources.addressPathPattern.test(value) : this.isNamedIn(value, page);
    return Object.isObject(value) && Object.values(value).some(t => this.names(t, page));
  }

  private isNamedIn(text: string, page: string): boolean {
    for (const { index } of text.matchAll(Resources.addressStartPattern))
      for (const address of this.addresses) {
        const end = index + address.length;
        if (address !== page && WebViewPopUpAddresses.endsAt(text, end) && text.slice(index, end) === address)
          return true;
      }
    return false;
  }

  private static endsAt(text: string, at: number): boolean {
    return at === text.length || Resources.addressEndPattern.test(text.charAt(at));
  }

  private static measure(value: JsonValue): number {
    if (Object.isString(value))
      return value.length;
    return Object.isObject(value) ? Object.values(value).reduce<number>((total, t) => total + WebViewPopUpAddresses.measure(t), 0) : 0;
  }

  private static cut(fields: JsonObject, page: string): JsonObject {
    return Object.fromEntries(Object.entries(fields).map(([name, value]) => [name, WebViewPopUpAddresses.cutValue(value, page)]));
  }

  private static cutValue(value: JsonValue, page: string): JsonValue {
    if (Object.isString(value))
      return value.replace(Resources.addressPattern, (address: string) => address === page ? address : address.split(Resources.addressDetailPattern, 1).join(String.empty));
    if (Array.isArray(value))
      return value.map(t => WebViewPopUpAddresses.cutValue(t, page));
    return Object.isPlainObject(value) ? WebViewPopUpAddresses.cut(value as JsonObject, page) : value;
  }

  private static originOf(url: JsonValue | undefined): string {
    return (Object.isString(url) ? URL.parse(url)?.origin : null) ?? Resources.nullOrigin;
  }
}
