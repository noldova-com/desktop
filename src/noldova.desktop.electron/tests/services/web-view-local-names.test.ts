/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewLocalNames } from "../../src/services/web-view-local-names.js";

@TestClass
export class WebViewLocalNamesTests {
  @TestMethod
  @TestData("http://nas/", true)
  @TestData("http://NAS./", true)
  @TestData("ws://nas:8080/live", true)
  @TestData("http://printer.local/", true)
  @TestData("http://printer.local./", true)
  @TestData("http://nas.home.arpa/", true)
  @TestData("https://nas.office.internal/", true)
  @TestData("http://router.lan/", true)
  @TestData("http://router.home/", true)
  @TestData("http://router.localdomain/", true)
  @TestData("http://localhost/", false)
  @TestData("http://localhost./", false)
  @TestData("http://app.localhost/", false)
  @TestData("https://example.com/", false)
  @TestData("https://mylocal.example/", false)
  @TestData("https://arpa.example/", false)
  @TestData("https://notlan.com/", false)
  @TestData("http://192.168.1.1/", false)
  @TestData("http://[fd00::1]/", false)
  @TestData("file:///etc/hosts", false)
  public coversOnlyNamesThatNobodyOwnsOnTheInternet(url: string, isCovered: boolean): void {
    Assert.areEqual(isCovered, WebViewLocalNames.covers(new URL(url)));
  }
}
