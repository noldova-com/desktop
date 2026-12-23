/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewRequest, WebViewResourceType } from "@noldova/desktop.protocol";

@TestClass
export class WebViewRequestTests {
  @TestMethod
  public pinsItsWireFormWithAndWithoutTheFramesOrigin(): void {
    const framed = { viewId: "1", url: "https://ads.example/ad.js", resourceType: "Script", pageOrigin: "https://example.com", frameOrigin: "https://frame.example" };
    const { frameOrigin, ...unframed } = framed;

    Assert.areEqual(JSON.stringify(framed), JSON.stringify(WebViewRequest.fromJson(framed).toJson()));
    Assert.areEqual(JSON.stringify(unframed), JSON.stringify(WebViewRequest.fromJson(unframed).toJson()));
    Assert.areEqual(frameOrigin, WebViewRequest.fromJson(framed).frameOrigin);
    Assert.isNull(WebViewRequest.fromJson(unframed).frameOrigin);
  }

  @TestMethod
  public pinsItsWireFormForAPopUpAndSaysNothingOfOneOtherwise(): void {
    const view = { viewId: "1", url: "https://ads.example/ad.js", resourceType: "Script", pageOrigin: "https://example.com" };
    const popUp = { ...view, isPopUp: true };

    Assert.areEqual(JSON.stringify(popUp), JSON.stringify(WebViewRequest.fromJson(popUp).toJson()));
    Assert.isTrue(WebViewRequest.fromJson(popUp).isPopUp);
    Assert.areEqual(JSON.stringify(view), JSON.stringify(WebViewRequest.fromJson({ ...view, isPopUp: false }).toJson()));
    Assert.isFalse(WebViewRequest.fromJson(view).isPopUp);
    Assert.areEqual("$.isPopUp", Assert.throws(() => WebViewRequest.fromJson({ ...view, isPopUp: "true" }), JsonException).path);
  }

  @TestMethod
  public refusesABlankTextAndAnUnknownResourceType(): void {
    const create = (viewId: string, url: string, page: string, frame: string | null): string | undefined =>
      Assert.throws(() => new WebViewRequest(viewId, url, WebViewResourceType.Image, page, frame), ArgumentException).parameterName;

    Assert.areEqual("viewId,url,pageOrigin,frameOrigin", [create(" ", "a", "b", null), create("1", " ", "b", null), create("1", "a", " ", null), create("1", "a", "b", " ")].join(","));
    Assert.areEqual("$.resourceType", Assert.throws(() => WebViewRequest.fromJson({ viewId: "1", url: "a", resourceType: "MainFrame", pageOrigin: "b" }), JsonException).path);
  }
}
