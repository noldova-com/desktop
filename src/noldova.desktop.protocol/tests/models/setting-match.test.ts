/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { JsonException, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { QualifiedName, SettingMatch } from "@noldova/desktop.protocol";

@TestClass
export class SettingMatchTests {
  @TestMethod
  @TestData("Chosen")
  @TestData(true)
  @TestData(false)
  public pinsItsWireForm(value: string | boolean): void {
    const text = `{"setting":"notes.start","value":${JSON.stringify(value)}}`;

    Assert.areEqual(text, JSON.stringify(new SettingMatch(QualifiedName.parse("notes.start"), value).toJson()));
    Assert.areEqual(text, JSON.stringify(SettingMatch.fromJson(JsonReader.parse(text).toJson()).toJson()));
  }

  @TestMethod
  @TestData("{\"setting\":\"start\",\"value\":\"Chosen\"}", "$.setting")
  @TestData("{\"setting\":\"notes.start\"}", "$.value")
  @TestData("{\"setting\":\"notes.start\",\"value\":1}", "$.value")
  @TestData("{\"setting\":\"notes.start\",\"value\":\"Chosen\",\"not\":true}", "$.not")
  public rejectsAWireMatchThatIsNotOne(text: string, path: string): void {
    Assert.areEqual(path, Assert.throws(() => SettingMatch.fromJson(JsonReader.parse(text).toJson()), JsonException).path);
  }
}
