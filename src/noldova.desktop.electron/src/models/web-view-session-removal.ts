/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { Resources } from "../resources.js";

export class WebViewSessionRemoval {
  private readonly hosts: readonly string[];
  private readonly addresses: readonly string[];

  public readonly marks: readonly Buffer[];

  public constructor(hosts: readonly string[], addresses: readonly string[]) {
    this.hosts = hosts;
    this.addresses = addresses.map(t => WebViewSessionRemoval.pageOf(t));
    this.marks = [...this.hosts, ...this.addresses].flatMap(t => [Buffer.from(t, Resources.utf16Encoding), Buffer.from(t)]).map(t => WebViewSessionRemoval.withoutCase(t));
  }

  public static fromJson(value: unknown): WebViewSessionRemoval {
    const reader = JsonReader.fromValue(value);
    return new WebViewSessionRemoval(WebViewSessionRemoval.readTexts(reader, Resources.hostsField), WebViewSessionRemoval.readTexts(reader, Resources.addressesField));
  }

  public static ofAll(addresses: readonly string[]): WebViewSessionRemoval {
    return new WebViewSessionRemoval([], [...new Set(addresses)].filter(t => !Object.isNull(WebViewSessionRemoval.hostOf(t)) || URL.parse(t)?.protocol === Resources.fileProtocol));
  }

  public covers(address: string): boolean {
    const host = WebViewSessionRemoval.hostOf(address);
    if (URL.parse(address)?.protocol === Resources.fileProtocol)
      return this.addresses.includes(WebViewSessionRemoval.pageOf(address));
    return !Object.isNull(host) && (this.hosts.includes(host) || this.addresses.includes(WebViewSessionRemoval.pageOf(address)));
  }

  public static withoutCase(text: Buffer): Buffer {
    return Buffer.from(text.toString(Resources.latin1Encoding).toLowerCase(), Resources.latin1Encoding);
  }

  private static readTexts(reader: JsonReader, field: string): readonly string[] {
    return reader.hasField(field) ? reader.readStringArray(field) : [];
  }

  private static hostOf(address: string): string | null {
    const host = URL.parse(URL.parse(address)?.origin ?? String.empty)?.host ?? String.empty;
    return host.length > 0 ? host : null;
  }

  private static pageOf(address: string): string {
    const page = URL.parse(address);
    if (Object.isNull(page))
      return address;
    page.hash = String.empty;
    page.username = String.empty;
    page.password = String.empty;
    return page.href;
  }
}
