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
import { QualifiedName, SettingCondition, SettingDefinition, SettingLocality, SettingMatch, SettingType } from "@noldova/desktop.protocol";

@TestClass
export class SettingDefinitionTests {
  private static readonly NAME: QualifiedName = QualifiedName.parse("chat.sendWithEnter");
  private static readonly CONVERSATION: QualifiedName = QualifiedName.parse("chat.conversation");
  private static readonly TEXT: string =
    "{\"name\":\"chat.sendWithEnter\",\"title\":\"Send with Enter\",\"description\":\"Sends a message when Enter is pressed.\",\"type\":{\"kind\":\"Boolean\"}," +
    "\"default\":true,\"locality\":\"Shared\",\"scopes\":[\"chat.conversation\"],\"page\":\"Chat\",\"group\":\"Composer\"}";

  @TestMethod
  public pinsItsWireForm(): void {
    const definition = SettingDefinition.fromJson(JsonReader.parse(SettingDefinitionTests.TEXT).toJson());

    Assert.areEqual(SettingDefinitionTests.TEXT, JSON.stringify(SettingDefinitionTests.create().toJson()));
    Assert.areEqual(SettingDefinitionTests.TEXT, JSON.stringify(definition.toJson()));
    Assert.areEqual("chat.sendWithEnter|Send with Enter|true|Shared|Chat|Composer", [
      definition.name.text, definition.title, definition.defaultValue, definition.locality, definition.page, definition.group
    ].join("|"));
    Assert.areEqual("Sends a message when Enter is pressed.", definition.description);
    Assert.areEqual("Boolean", definition.type.kind);
  }

  @TestMethod
  public carriesTheConditionItShowsWithOnlyWhenItHasOne(): void {
    const text = SettingDefinitionTests.TEXT.replace("\"group\":\"Composer\"", "\"group\":\"Composer\",\"shownWith\":\"PermissionsModule\"");
    const definition = SettingDefinition.fromJson(JsonReader.parse(text).toJson());

    Assert.areEqual(SettingCondition.PermissionsModule, definition.shownWith);
    Assert.areEqual(text, JSON.stringify(definition.toJson()));
    Assert.isNull(SettingDefinitionTests.create().shownWith);
  }

  @TestMethod
  public carriesTheOptionItShowsWithOnlyWhenItHasOne(): void {
    const text = SettingDefinitionTests.TEXT.replace("\"group\":\"Composer\"", "\"group\":\"Composer\",\"shownWhile\":{\"setting\":\"chat.keys\",\"value\":\"Own\"}");
    const definition = SettingDefinition.fromJson(JsonReader.parse(text).toJson());

    Assert.areEqual("chat.keys=Own", `${definition.shownWhile?.setting.text ?? String.empty}=${definition.shownWhile?.value ?? String.empty}`);
    Assert.areEqual(text, JSON.stringify(definition.toJson()));
    Assert.isNull(SettingDefinitionTests.create().shownWhile);
  }

  @TestMethod
  public tellsTheScopesThatMayOverrideIt(): void {
    const definition = SettingDefinitionTests.create();

    Assert.isTrue(definition.isScopedBy(QualifiedName.parse("chat.conversation")));
    Assert.isFalse(definition.isScopedBy(QualifiedName.parse("projects.project")));
    Assert.areEqual("chat.conversation", definition.scopes.map(t => t.text).join(","));
  }

  @TestMethod
  public namesWhatMakesItInvalid(): void {
    const name = SettingDefinitionTests.NAME;
    const type = SettingType.boolean();
    const shared = SettingLocality.Shared;
    const create = (build: () => SettingDefinition): ArgumentException => Assert.throws(build, ArgumentException);

    Assert.areEqual("title,description,page,group,default,scopes,scopes,shownWhile,platforms,platforms,platforms", [
      create(() => new SettingDefinition(name, " ", "Sends.", type, true, shared, [], "Chat", "Composer")).parameterName,
      create(() => new SettingDefinition(name, "Send", String.empty, type, true, shared, [], "Chat", "Composer")).parameterName,
      create(() => new SettingDefinition(name, "Send", "Sends.", type, true, shared, [], String.empty, "Composer")).parameterName,
      create(() => new SettingDefinition(name, "Send", "Sends.", type, true, shared, [], "Chat", " ")).parameterName,
      create(() => new SettingDefinition(name, "Send", "Sends.", type, "yes", shared, [], "Chat", "Composer")).parameterName,
      create(() => new SettingDefinition(name, "Send", "Sends.", type, true, shared, [SettingDefinitionTests.CONVERSATION, QualifiedName.parse("chat.conversation")], "Chat", "Composer")).parameterName,
      create(() => new SettingDefinition(name, "Send", "Sends.", type, true, SettingLocality.Device, [SettingDefinitionTests.CONVERSATION], "Chat", "Composer")).parameterName,
      create(() => new SettingDefinition(name, "Send", "Sends.", type, true, shared, [], "Chat", "Composer", null, new SettingMatch(QualifiedName.parse("chat.sendWithEnter"), "On"))).parameterName,
      ...[[], ["linux", "linux"], ["win32"]].map(t => create(() => new SettingDefinition(name, "Send", "Sends.", type, true, shared, [], "Chat", "Composer", null, null, t)).parameterName)
    ].join(","));
  }

  @TestMethod
  @TestData("type", "{\"kind\":\"Color\"}", "$.type.kind")
  @TestData("default", "\"yes\"", "$.default")
  @TestData("locality", "\"Everywhere\"", "$.locality")
  @TestData("scopes", "[\"conversation\"]", "$.scopes")
  @TestData("shownWith", "\"Always\"", "$.shownWith")
  @TestData("shownWith", "null", "$.shownWith")
  @TestData("shownWhile", "null", "$.shownWhile")
  @TestData("shownWhile", "{\"setting\":\"keys\",\"value\":\"Own\"}", "$.shownWhile.setting")
  @TestData("shownWhile", "{\"setting\":\"chat.sendWithEnter\",\"value\":\"Own\"}", "$.shownWhile")
  @TestData("platforms", "null", "$.platforms")
  @TestData("platforms", "[]", "$.platforms")
  @TestData("platforms", "[\"win32\"]", "$.platforms")
  @TestData("extra", "1", "$.extra")
  public rejectsAWireDefinitionThatIsNotOne(field: string, value: string, path: string): void {
    const json = { ...JsonReader.parse(SettingDefinitionTests.TEXT).toJson(), [field]: JSON.parse(value) };

    Assert.areEqual(path, Assert.throws(() => SettingDefinition.fromJson(json), JsonException).path);
  }

  @TestMethod
  public keepsThePlatformsItShowsOnInItsWireForm(): void {
    const json = { ...SettingDefinitionTests.create().toJson(), platforms: ["windows", "macos"] };

    const definition = SettingDefinition.fromJson(json);

    Assert.areEqual("windows,macos", definition.platforms?.join());
    Assert.areEqual(JSON.stringify(json), JSON.stringify(definition.toJson()));
    Assert.isNull(SettingDefinitionTests.create().platforms);
  }

  private static create(): SettingDefinition {
    return new SettingDefinition(SettingDefinitionTests.NAME, "Send with Enter", "Sends a message when Enter is pressed.", SettingType.boolean(), true,
      SettingLocality.Shared, [SettingDefinitionTests.CONVERSATION], "Chat", "Composer");
  }
}
