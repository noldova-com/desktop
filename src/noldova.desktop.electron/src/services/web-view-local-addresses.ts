/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { isIP } from "node:net";
import { networkInterfaces } from "node:os";

import "@noldova/context.core";

import { WebAddressKind } from "../enums/web-address-kind.js";
import { Resources } from "../resources.js";
import { WebViewIpv6 } from "./web-view-ipv6.js";
import { WebViewOriginCheck } from "./web-view-origin-check.js";

export class WebViewLocalAddresses {
  private readonly readOwn: () => readonly string[];

  public constructor(readOwn: () => readonly string[]) {
    this.readOwn = readOwn;
  }

  public static readOwn(): readonly string[] {
    return Object.values(networkInterfaces()).flat().filter(t => !Object.isUndefined(t)).map(t => t.address);
  }

  public static plain(address: string): string {
    const [plain = String.empty] = address.toLowerCase().replace(Resources.webViewBracketsPattern, String.empty).split(Resources.webViewZoneSeparator);
    return isIP(plain) === Resources.ipv6Version ? WebViewIpv6.readHextets(plain).map(t => t.toString(Resources.hextetRadix)).join(Resources.ipv6Separator) : plain;
  }

  public static arePrivate(addresses: readonly string[]): boolean {
    return addresses.length > 0 && addresses.every(t => isIP(t) !== 0 && WebViewLocalAddresses.isLocal(WebViewLocalAddresses.plain(t)));
  }

  public accepts(addresses: readonly string[]): boolean {
    const plain = addresses.map(t => WebViewLocalAddresses.plain(t));
    return plain.every(t => isIP(t) !== 0) && plain.some(t => WebViewLocalAddresses.isLocal(t)) && plain.every(t => WebViewLocalAddresses.isLocal(t) || this.isOwnSubnet(t));
  }

  private isOwnSubnet(address: string): boolean {
    const subnet = WebViewLocalAddresses.subnetOf(address);
    return !Object.isNull(subnet) && WebViewOriginCheck.classify(address) === WebAddressKind.Public
      && this.readOwn().some(t => WebViewLocalAddresses.subnetOf(WebViewLocalAddresses.plain(t)) === subnet);
  }

  private static isLocal(address: string): boolean {
    const kind = WebViewOriginCheck.classify(address);
    return kind === WebAddressKind.Private || (kind === WebAddressKind.LinkLocal && Resources.ipv6LinkLocalPattern.test(address));
  }

  private static subnetOf(address: string): string | null {
    return isIP(address) === Resources.ipv6Version ? address.split(Resources.ipv6Separator).slice(0, Resources.webViewSubnetHextets).join(Resources.ipv6Separator) : null;
  }
}
