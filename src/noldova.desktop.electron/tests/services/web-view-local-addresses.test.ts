/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { isIP } from "node:net";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewLocalAddresses } from "../../src/services/web-view-local-addresses.js";

@TestClass
export class WebViewLocalAddressesTests {
  @TestMethod
  @TestData("a private address", "192.168.1.20", true)
  @TestData("two private addresses", "192.168.1.20 192.168.1.21", true)
  @TestData("a unique local address", "fd00::20", true)
  @TestData("a link-local address with its zone", "fe80::1%en0", true)
  @TestData("private with link-local", "192.168.1.20 fe80::1%12", true)
  @TestData("private with a public one in this computer's network", "192.168.1.20 2001:db8:1:2::20", true)
  @TestData("private with a public one of another network", "192.168.1.20 2001:db8:1:3::20", false)
  @TestData("only a public one in this computer's network", "2001:db8:1:2::20", false)
  @TestData("a public address", "93.184.216.34", false)
  @TestData("private with public", "192.168.1.20 93.184.216.34", false)
  @TestData("private with a public one written as IPv6", "192.168.1.20 ::ffff:93.184.216.34", false)
  @TestData("private with link-local IPv4", "192.168.1.20 169.254.1.1", false)
  @TestData("private with link-local IPv4 written as IPv6", "192.168.1.20 ::ffff:169.254.1.1", false)
  @TestData("private with loopback", "192.168.1.20 127.0.0.1", false)
  @TestData("private with unspecified", "192.168.1.20 0.0.0.0", false)
  @TestData("private with something else", "192.168.1.20 nas", false)
  @TestData("no address", "", false)
  public acceptsOnlyAnswersOfThePersonsOwnNetwork(_name: string, addresses: string, isAccepted: boolean): void {
    const local = new WebViewLocalAddresses(() => ["192.168.1.5", "fe80::5%en0", "2001:db8:1:2::5"]);

    Assert.areEqual(isAccepted, local.accepts(addresses.split(" ").filter(t => t.length > 0)));
  }

  @TestMethod
  @TestData("FE80::1%en0", "fe80:0:0:0:0:0:0:1")
  @TestData("[fd00::0020]", "fd00:0:0:0:0:0:0:20")
  @TestData("192.168.1.20", "192.168.1.20")
  public writesAnAddressInOneWay(address: string, plain: string): void {
    Assert.areEqual(plain, WebViewLocalAddresses.plain(address));
  }

  @TestMethod
  public readsThisComputersOwnAddresses(): void {
    const own = WebViewLocalAddresses.readOwn();

    Assert.isTrue(own.every(t => isIP(WebViewLocalAddresses.plain(t)) !== 0));
  }
}
