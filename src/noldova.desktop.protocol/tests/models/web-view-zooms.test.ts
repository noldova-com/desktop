/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewZooms } from "@noldova/desktop.protocol";

@TestClass
export class WebViewZoomsTests {
  @TestMethod
  public pinsItsWireForm(): void {
    const texts = [new WebViewZooms(1.25), new WebViewZooms(1, new Map()), new WebViewZooms(0.25, new Map([["docs.example.com", 1.5], ["[::1]", 5], ["__proto__", 2]]))]
      .map(t => [JSON.stringify(t.toJson()), JSON.stringify(WebViewZooms.fromJson(t.toJson()).toJson())]);

    Assert.areEqual([
      "{\"usual\":1.25}", "{\"usual\":1,\"hosts\":{}}", "{\"usual\":0.25,\"hosts\":{\"docs.example.com\":1.5,\"[::1]\":5,\"__proto__\":2}}"
    ].map(t => `${t} ${t}`).join("|"), texts.map(t => t.join(" ")).join("|"));
  }

  @TestMethod
  public givesAHostItsOwnZoomAndAnyOtherTheUsual(): void {
    const zooms = new WebViewZooms(1.1, new Map([["example.com", 1.5]]));

    Assert.areEqual("1.5,1.1,1.1,1.1", [zooms.zoomOf("example.com"), zooms.zoomOf("docs.example.com"), zooms.zoomOf(""), new WebViewZooms(1.1).zoomOf("example.com")].join(","));
  }

  @TestMethod
  public keepsTheHostsItWasGiven(): void {
    const hosts = new Map([["example.com", 1.5]]);
    const zooms = new WebViewZooms(1, hosts);

    hosts.clear();

    Assert.areEqual(1.5, zooms.zoomOf("example.com"));
  }

  @TestMethod
  @TestData(0.24)
  @TestData(5.01)
  @TestData(Number.NaN)
  public refusesAZoomOutsideTheLimits(factor: number): void {
    Assert.areEqual("usual", Assert.throws(() => new WebViewZooms(factor), ArgumentException).parameterName);
    Assert.areEqual("hosts", Assert.throws(() => new WebViewZooms(1, new Map([["example.com", factor]])), ArgumentException).parameterName);
  }

  @TestMethod
  @TestData("")
  @TestData("Example.com")
  @TestData("example.com:8443")
  @TestData("https://example.com")
  @TestData("a b")
  public refusesATextThatIsNotExactlyAHostName(host: string): void {
    Assert.areEqual("hosts", Assert.throws(() => new WebViewZooms(1, new Map([[host, 1]])), ArgumentException).parameterName);
  }

  @TestMethod
  public refusesMoreHostsThanItsLimit(): void {
    const hosts = (count: number): ReadonlyMap<string, number> => new Map(Array.from({ length: count }, (_, t) => [`h${t}.example`, 1.5]));

    Assert.areEqual(5000, new WebViewZooms(1, hosts(5000)).hosts?.size);
    Assert.throws(() => new WebViewZooms(1, hosts(5001)), ArgumentException);
  }

  @TestMethod
  public namesTheInvalidField(): void {
    Assert.areEqual("$.usual", Assert.throws(() => WebViewZooms.fromJson({ usual: "1" }), JsonException).path);
    Assert.areEqual("$.hosts", Assert.throws(() => WebViewZooms.fromJson({ usual: 1, hosts: [] }), JsonException).path);
    Assert.areEqual("$.extra", Assert.throws(() => WebViewZooms.fromJson({ usual: 1, extra: 1 }), JsonException).path);
  }

  @TestMethod
  @TestData("wide")
  @TestData("1.5")
  @TestData(true)
  public refusesAHostsZoomThatIsNotANumber(factor: string | boolean): void {
    const refused = Assert.throws(() => WebViewZooms.fromJson({ usual: 1, hosts: { example: factor } }), JsonException);

    Assert.areEqual("$.hosts.example", refused.path);
  }
}
