/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentOutOfRangeException } from "@noldova/context.exceptions";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WindowKeyList } from "@noldova/desktop.protocol";

@TestClass
export class WindowKeyListTests {
  @TestMethod
  public pinsItsWireForm(): void {
    const list = WindowKeyList.fromJson(new WindowKeyList(["main", "window-5d1f0c2e", "main"]).toJson());

    Assert.areEqual("{\"keys\":[\"main\",\"window-5d1f0c2e\"]}", JSON.stringify(list.toJson()));
    Assert.areEqual("{\"keys\":[]}", JSON.stringify(WindowKeyList.fromJson({ keys: [] }).toJson()));
  }

  @TestMethod
  @TestData("")
  @TestData(" ")
  public rejectsABlankOrLongKey(key: string): void {
    Assert.throws(() => new WindowKeyList(["main", key]), ArgumentOutOfRangeException);
    Assert.throws(() => new WindowKeyList(["k".repeat(65)]), ArgumentOutOfRangeException);
    Assert.areEqual("$.keys", Assert.throws(() => WindowKeyList.fromJson({ keys: ["main", key] }), JsonException).path);
  }

  @TestMethod
  public rejectsMissingKeysAndUnknownFields(): void {
    Assert.areEqual("$.keys", Assert.throws(() => WindowKeyList.fromJson({}), JsonException).path);
    Assert.isTrue(Assert.throws(() => WindowKeyList.fromJson({ keys: [3] }), JsonException).path.startsWith("$.keys"));
    Assert.areEqual("$.window", Assert.throws(() => WindowKeyList.fromJson({ keys: [], window: 3 }), JsonException).path);
  }
}
