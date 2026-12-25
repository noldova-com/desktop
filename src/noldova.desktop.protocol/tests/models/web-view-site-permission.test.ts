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
import { WebViewPermission, WebViewPermissionSetting, WebViewSitePermission } from "@noldova/desktop.protocol";

@TestClass
export class WebViewSitePermissionTests {
  @TestMethod
  public pinsItsWireForm(): void {
    const choice = new WebViewSitePermission("https://example.com:8443", WebViewPermission.ClipboardRead, WebViewPermissionSetting.Block);
    const text = "{\"origin\":\"https://example.com:8443\",\"permission\":\"ClipboardRead\",\"setting\":\"Block\"}";

    Assert.areEqual(text, JSON.stringify(choice.toJson()));
    Assert.areEqual(text, JSON.stringify(WebViewSitePermission.fromJson(choice.toJson()).toJson()));
  }

  @TestMethod
  @TestData("https://example.com/")
  @TestData("example.com")
  @TestData("null")
  @TestData("https://Example.com")
  @TestData("")
  public refusesATextThatIsNotExactlyAnOrigin(origin: string): void {
    const error = Assert.throws(() => new WebViewSitePermission(origin, WebViewPermission.Camera, WebViewPermissionSetting.Allow), ArgumentException);

    Assert.areEqual("origin", error.parameterName);
  }

  @TestMethod
  public takesAHostNameWithAnUnderscore(): void {
    Assert.areEqual("https://my_site.example.com", new WebViewSitePermission("https://my_site.example.com", WebViewPermission.Camera, WebViewPermissionSetting.Allow).origin);
  }

  @TestMethod
  public refusesAnOriginOverItsLimit(): void {
    const origin = `https://${"a".repeat(2041)}`;

    Assert.throws(() => new WebViewSitePermission(origin, WebViewPermission.Camera, WebViewPermissionSetting.Allow), ArgumentException);
  }

  @TestMethod
  public namesTheInvalidField(): void {
    const valid = new WebViewSitePermission("https://example.com", WebViewPermission.Camera, WebViewPermissionSetting.Allow).toJson();

    Assert.areEqual("$.permission", Assert.throws(() => WebViewSitePermission.fromJson({ ...valid, permission: "location" }), JsonException).path);
    Assert.areEqual("$.setting", Assert.throws(() => WebViewSitePermission.fromJson({ ...valid, setting: "Maybe" }), JsonException).path);
    Assert.areEqual("$.extra", Assert.throws(() => WebViewSitePermission.fromJson({ ...valid, extra: 1 }), JsonException).path);
  }
}
