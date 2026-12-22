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

  public note(url: string): void {
    this.hasPopUp = true;
    const address = URL.parse(url);
    if (Object.isNull(address) || !Resources.webViewSchemes.includes(address.protocol))
      return;
    if (this.addresses.size >= Resources.popUpAddressLimit) {
      this.isFull = true;
      return;
    }
    this.addresses.add(address.href);
    address.hash = String.empty;
    this.addresses.add(address.href);
  }

  public clear(): void {
    this.addresses.clear();
    this.hasPopUp = false;
    this.isFull = false;
  }

  public leaveOut(method: string, fields: JsonObject, page: string): JsonObject | null {
    if (method === Resources.windowOpenEvent)
      return { ...fields, [Resources.urlField]: WebViewPopUpAddresses.originOf(fields[Resources.urlField]) };
    if (!this.hasPopUp)
      return fields;
    if (Resources.reportingDomains.some(t => method.startsWith(t)))
      return this.isFull || this.names(fields, page) ? null : WebViewPopUpAddresses.cut(fields);
    const initiator = fields[Resources.initiatorField];
    if (!Object.isPlainObject(initiator))
      return fields;
    const { [Resources.initiatorField]: _initiator, ...others } = fields;
    return this.isFull || this.names(initiator, page) ? others : { ...others, [Resources.initiatorField]: WebViewPopUpAddresses.cut(initiator as JsonObject) };
  }

  private names(value: JsonValue, page: string): boolean {
    if (Object.isString(value))
      return [...this.addresses].some(t => t !== page && WebViewPopUpAddresses.holds(value, t));
    return Object.isObject(value) && Object.values(value).some(t => this.names(t, page));
  }

  private static holds(text: string, address: string): boolean {
    for (let at = text.indexOf(address); at >= 0; at = text.indexOf(address, at + 1)) {
      const next = text.charAt(at + address.length);
      if (next.length === 0 || Resources.addressEndPattern.test(next))
        return true;
    }
    return false;
  }

  private static cut(fields: JsonObject): JsonObject {
    return Object.fromEntries(Object.entries(fields).map(([name, value]) =>
      [name, name === Resources.urlField && Object.isString(value) ? value.replace(Resources.addressDetailPattern, String.empty) : WebViewPopUpAddresses.cutValue(value)]));
  }

  private static cutValue(value: JsonValue): JsonValue {
    if (Array.isArray(value))
      return value.map(t => WebViewPopUpAddresses.cutValue(t));
    return Object.isPlainObject(value) ? WebViewPopUpAddresses.cut(value as JsonObject) : value;
  }

  private static originOf(url: JsonValue | undefined): string {
    return (Object.isString(url) ? URL.parse(url)?.origin : null) ?? Resources.nullOrigin;
  }
}
