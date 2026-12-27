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
import { WebViewKeyAccount } from "@noldova/desktop.protocol";

@TestClass
export class WebViewKeyAccountTests {
  @TestMethod
  public pinsItsWireForm(): void {
    const account = new WebViewKeyAccount("AQID", "ada@example.com");
    const text = "{\"id\":\"AQID\",\"name\":\"ada@example.com\"}";

    Assert.areEqual(text, JSON.stringify(account.toJson()));
    Assert.areEqual(text, JSON.stringify(WebViewKeyAccount.fromJson(account.toJson()).toJson()));
  }

  @TestMethod
  @TestData("", "ada", "id")
  @TestData("AQID", "a".repeat(201), "name")
  public refusesABlankIdAndANameOverItsLimit(id: string, name: string, field: string): void {
    Assert.areEqual(field, Assert.throws(() => new WebViewKeyAccount(id, name), ArgumentException).parameterName);
  }

  @TestMethod
  public namesTheInvalidField(): void {
    Assert.areEqual("$.name", Assert.throws(() => WebViewKeyAccount.fromJson({ id: "AQID", name: 1 }), JsonException).path);
    Assert.areEqual("$.extra", Assert.throws(() => WebViewKeyAccount.fromJson({ id: "AQID", name: "ada", extra: 1 }), JsonException).path);
  }
}
