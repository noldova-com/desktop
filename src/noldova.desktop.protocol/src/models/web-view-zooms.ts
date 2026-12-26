/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class WebViewZooms {
  private static readonly FIELDS: readonly string[] = [Resources.usualField, Resources.hostsField];

  public readonly usual: number;
  public readonly hosts: ReadonlyMap<string, number> | null;

  public constructor(usual: number, hosts: ReadonlyMap<string, number> | null = null) {
    if (!WebViewZooms.isZoom(usual))
      throw new ArgumentException(Resources.webViewZoomInvalid, Resources.usualField);
    if (!Object.isNull(hosts) && (hosts.size > Resources.webViewZoomHostsLimit || ![...hosts].every(([host, factor]) => WebViewZooms.isHost(host) && WebViewZooms.isZoom(factor))))
      throw new ArgumentException(Resources.webViewZoomHostsInvalid, Resources.hostsField);

    this.usual = usual;
    this.hosts = Object.isNull(hosts) ? null : new Map(hosts);
  }

  public static fromJson(value: unknown, path?: string): WebViewZooms {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, WebViewZooms.FIELDS);
    const hosts = reader.hasField(Resources.hostsField) ? reader.readObject(Resources.hostsField) : null;
    return WireContract.create(reader, () => new WebViewZooms(
      reader.readNumber(Resources.usualField),
      Object.isNull(hosts) ? null : new Map(Object.keys(hosts.toJson()).map(t => [t, hosts.readNumber(t)]))));
  }

  public zoomOf(host: string): number {
    return this.hosts?.get(host) ?? this.usual;
  }

  public toJson(): JsonObject {
    return { [Resources.usualField]: this.usual, ...Object.isNull(this.hosts) ? {} : { [Resources.hostsField]: Object.fromEntries(this.hosts) } };
  }

  private static isZoom(value: number): boolean {
    return value >= Resources.webViewZoomMinimum && value <= Resources.webViewZoomMaximum;
  }

  private static isHost(value: string): boolean {
    const address: string = Resources.formatHostAddress(value);
    return !String.isNullOrEmpty(value) && URL.canParse(address) && new URL(address).hostname === value;
  }
}
