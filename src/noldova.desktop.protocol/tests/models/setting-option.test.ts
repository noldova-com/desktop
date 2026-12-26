/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { SettingCondition, SettingOption } from "@noldova/desktop.protocol";

@TestClass
export class SettingOptionTests {
  @TestMethod
  public pinsItsWireForm(): void {
    const text = "{\"value\":\"Dark\",\"title\":\"Dark\"}";

    Assert.areEqual(text, JSON.stringify(new SettingOption("Dark", "Dark").toJson()));
    Assert.areEqual(text, JSON.stringify(SettingOption.fromJson(JsonReader.parse(text).toJson()).toJson()));
  }

  @TestMethod
  public keepsWhatItShowsWithAndWhetherTheAppHidesIt(): void {
    const plain = new SettingOption("Keep", "Keep it");
    const text = "{\"value\":\"Close\",\"title\":\"Close\",\"shownWith\":\"BrowserModule\",\"hidden\":true}";
    const hidden = SettingOption.fromJson(JsonReader.parse(text).toJson());

    Assert.areEqual("null false", `${String(plain.shownWith)} ${plain.isHidden}`);
    Assert.areEqual("BrowserModule true", `${String(hidden.shownWith)} ${hidden.isHidden}`);
    Assert.areEqual(text, JSON.stringify(new SettingOption("Close", "Close", SettingCondition.BrowserModule, true).toJson()));
    Assert.areEqual(text.replace(",\"hidden\":true", String.empty), JSON.stringify(new SettingOption("Close", "Close",
      SettingCondition.BrowserModule).toJson()));
  }

  @TestMethod
  public namesTheBlankPart(): void {
    Assert.areEqual("value", Assert.throws(() => new SettingOption(" ", "Dark"), ArgumentException).parameterName);
    Assert.areEqual("title", Assert.throws(() => new SettingOption("Dark", String.empty), ArgumentException).parameterName);
    Assert.areEqual("title", Assert.throws(() => new SettingOption(String.empty, " "), ArgumentException).parameterName);
  }

  @TestMethod
  public takesAnEmptyValueWithATitle(): void {
    const option = SettingOption.fromJson(JsonReader.parse("{\"value\":\"\",\"title\":\"Provider default\"}").toJson());

    Assert.areEqual("{\"value\":\"\",\"title\":\"Provider default\"}", JSON.stringify(option.toJson()));
  }

  @TestMethod
  @TestData("{\"value\":\"Dark\"}", "$.title")
  @TestData("{\"value\":\"Dark\",\"title\":\"Dark\",\"icon\":\"moon\"}", "$.icon")
  @TestData("{\"value\":\"Dark\",\"title\":\"Dark\",\"shownWith\":\"Always\"}", "$.shownWith")
  @TestData("{\"value\":\"Dark\",\"title\":\"Dark\",\"hidden\":1}", "$.hidden")
  public rejectsAWireOptionThatIsNotOne(text: string, path: string): void {
    Assert.areEqual(path, Assert.throws(() => SettingOption.fromJson(JsonReader.parse(text).toJson()), JsonException).path);
  }
}
