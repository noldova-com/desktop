/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WindowStateKey, WindowStateWrite, WindowStateWrites } from "@noldova/desktop.protocol";

@TestClass
export class WindowStateWritesTests {
  @TestMethod
  public pinsItsWireForm(): void {
    const text = "{\"writes\":[{\"device\":\"d1\",\"window\":\"main\",\"value\":{\"version\":3}},{\"device\":\"d1\",\"window\":\"window-2\",\"value\":{}}]}";
    const writes = new WindowStateWrites([new WindowStateWrite(new WindowStateKey("d1", "main"), { version: 3 }), new WindowStateWrite(new WindowStateKey("d1", "window-2"), {})]);

    Assert.areEqual(text, JSON.stringify(writes.toJson()));
    Assert.areEqual(text, JSON.stringify(WindowStateWrites.fromJson(JsonReader.parse(text).toJson()).toJson()));
  }

  @TestMethod
  @TestData("{}", "$.writes")
  @TestData("{\"writes\":[]}", "$.writes")
  @TestData("{\"writes\":[{\"device\":\"d1\",\"window\":\"main\"}]}", "$.writes.0.value")
  @TestData("{\"writes\":[{\"device\":\"d1\",\"window\":\"main\",\"value\":{}}],\"extra\":1}", "$.extra")
  public rejectsWritesThatAreNone(text: string, path: string): void {
    Assert.areEqual(path, Assert.throws(() => WindowStateWrites.fromJson(JsonReader.parse(text).toJson()), JsonException).path);
  }

  @TestMethod
  public needsAWrite(): void {
    Assert.areEqual("writes", Assert.throws(() => new WindowStateWrites([]), ArgumentException).parameterName);
  }
}
