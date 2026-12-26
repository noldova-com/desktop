/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException, JsonReader, type JsonValue } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { QualifiedName, SettingCondition, SettingKind, SettingOption, SettingType } from "@noldova/desktop.protocol";

class AcceptanceCase {
  public readonly type: SettingType;
  public readonly accepted: readonly JsonValue[];
  public readonly refused: readonly JsonValue[];

  public constructor(type: SettingType, accepted: readonly JsonValue[], refused: readonly JsonValue[]) {
    this.type = type;
    this.accepted = accepted;
    this.refused = refused;
  }
}

@TestClass
export class SettingTypeTests {
  private static readonly MODES: SettingType = SettingType.choice([new SettingOption("Light", "Light"), new SettingOption("Dark", "Dark")]);
  private static readonly TEMPLATES: SettingType = SettingType.action(QualifiedName.parse("notes.openTemplates"), "Open templates");

  @TestMethod
  public pinsTheWireFormOfEachKind(): void {
    const types = [SettingType.boolean(), SettingTypeTests.MODES, SettingType.number(12, 18, 1), SettingType.text(200), SettingType.modules(), SettingType.keyBindings(), SettingType.languages(), SettingTypeTests.TEMPLATES,
      SettingType.dynamicChoice()];
    const texts = types.map(t => JSON.stringify(t.toJson()));

    Assert.areEqual(JSON.stringify([
      "{\"kind\":\"Boolean\"}",
      "{\"kind\":\"Choice\",\"options\":[{\"value\":\"Light\",\"title\":\"Light\"},{\"value\":\"Dark\",\"title\":\"Dark\"}]}",
      "{\"kind\":\"Number\",\"minimum\":12,\"maximum\":18,\"step\":1}",
      "{\"kind\":\"Text\",\"maxLength\":200}",
      "{\"kind\":\"Modules\"}",
      "{\"kind\":\"KeyBindings\"}",
      "{\"kind\":\"Languages\"}",
      "{\"kind\":\"Action\",\"command\":\"notes.openTemplates\",\"label\":\"Open templates\"}",
      "{\"kind\":\"Choice\",\"dynamic\":true}"
    ]), JSON.stringify(texts));
    Assert.areEqual(JSON.stringify(texts), JSON.stringify(texts.map(t => JSON.stringify(SettingType.fromJson(JsonReader.parse(t).toJson()).toJson()))));
    Assert.areEqual("Choice,Number", [SettingTypeTests.MODES.kind, types[2]?.kind].join(","));
    Assert.areEqual("12,18,1,200", [types[2]?.minimum, types[2]?.maximum, types[2]?.step, types[3]?.maxLength].join(","));
    Assert.areEqual("Light,Dark", SettingTypeTests.MODES.options.map(t => t.value).join(","));
    Assert.areEqual("notes.openTemplates,Open templates", [SettingTypeTests.TEMPLATES.command?.text, SettingTypeTests.TEMPLATES.label].join(","));
    Assert.areEqual(",", [SettingTypeTests.MODES.command, SettingTypeTests.MODES.label].join(","));
    Assert.areEqual("false,true,0", [SettingTypeTests.MODES.isDynamic, types[8]?.isDynamic, types[8]?.options.length].join(","));
  }

  @TestMethod
  public pinsTheWireFormOfACheckedText(): void {
    const checked = SettingType.text(200, true);

    Assert.areEqual("{\"kind\":\"Text\",\"maxLength\":200,\"checked\":true}", JSON.stringify(checked.toJson()));
    Assert.areEqual("true,false,false", [SettingType.fromJson(checked.toJson()).isChecked, SettingType.text(200).isChecked, SettingType.dynamicChoice().isChecked].join(","));
    Assert.isTrue(checked.accepts("github.com, not a host"));
  }

  @TestMethod
  public pinsTheWireFormOfANumberDrawnAsASlider(): void {
    const slider = SettingType.number(0, 1, 0.05, true);

    Assert.areEqual("{\"kind\":\"Number\",\"minimum\":0,\"maximum\":1,\"step\":0.05,\"display\":\"slider\"}", JSON.stringify(slider.toJson()));
    Assert.areEqual("true,false,false", [SettingType.fromJson(slider.toJson()).isSlider, SettingType.number(0, 1, 0.05).isSlider, SettingType.text(200).isSlider].join(","));
    Assert.isTrue(slider.accepts(0.5));
  }

  @TestMethod
  public pinsTheWireFormOfANumberThatMayBeUnlimited(): void {
    const unlimited = SettingType.number(0, 100, 1, false, true);
    const read = SettingType.fromJson(unlimited.toJson());

    Assert.areEqual("{\"kind\":\"Number\",\"minimum\":0,\"maximum\":100,\"step\":1,\"unlimited\":true}", JSON.stringify(unlimited.toJson()));
    Assert.areEqual("true,false,false,false", [read.isUnlimited, read.isSlider, SettingType.number(0, 100, 1).isUnlimited, SettingType.text(200).isUnlimited].join(","));
    Assert.areEqual("{\"kind\":\"Number\",\"minimum\":0,\"maximum\":1,\"step\":0.05,\"display\":\"slider\",\"unlimited\":true}",
      JSON.stringify(SettingType.fromJson(SettingType.number(0, 1, 0.05, true, true).toJson()).toJson()));
    Assert.areEqual("true,true,true,false,false,false", [read.accepts(null), read.accepts(0), read.accepts(100), read.accepts(101), read.accepts(1.5), read.accepts("4")].join(","));
    Assert.areEqual("false,false", [SettingType.number(0, 100, 1).accepts(null), SettingType.number(0, 100, 1, true).accepts(null)].join(","));
  }

  @TestMethod
  public pinsTheWireFormOfAList(): void {
    const list = SettingType.list(260, true, [";", "\n"]);
    const plain = SettingType.list(80);

    Assert.areEqual("{\"kind\":\"List\",\"maxLength\":260,\"checked\":true,\"split\":[\";\",\"\\n\"]}", JSON.stringify(list.toJson()));
    Assert.areEqual("{\"kind\":\"List\",\"maxLength\":80}", JSON.stringify(plain.toJson()));
    Assert.areEqual(JSON.stringify(list.toJson()), JSON.stringify(SettingType.fromJson(list.toJson()).toJson()));
    Assert.areEqual(JSON.stringify(plain.toJson()), JSON.stringify(SettingType.fromJson(plain.toJson()).toJson()));
    Assert.areEqual("List,260,true,;|\n", [list.kind, list.maxLength, list.isChecked, list.separators.join("|")].join(","));
    Assert.areEqual("false,0", [plain.isChecked, plain.separators.length].join(","));
    Assert.areEqual(0, SettingType.text(200).separators.length);
  }

  @TestMethod
  public readsAOneLineValueAsTheItemsItsSeparatorsSplit(): void {
    const list = SettingType.list(260, false, [";", "\n"]);

    Assert.areEqual(JSON.stringify(["*.log", "dist", "build", "a b"]), JSON.stringify(list.fromStored(" *.log; dist\r\nbuild;;\n a b ;")));
    Assert.areEqual(JSON.stringify([]), JSON.stringify(list.fromStored(" ; ")));
    Assert.areEqual(JSON.stringify(["x"]), JSON.stringify(list.fromStored(["x"])));
    Assert.areEqual("a;b", SettingType.list(260).fromStored("a;b"));
    Assert.areEqual("a;b", SettingType.text(260).fromStored("a;b"));
    Assert.isTrue(list.accepts(list.fromStored("*.log; dist")));
  }

  @TestMethod
  @TestData("{\"kind\":\"List\"}")
  @TestData("{\"kind\":\"List\",\"maxLength\":0}")
  @TestData("{\"kind\":\"List\",\"maxLength\":10,\"checked\":false}")
  @TestData("{\"kind\":\"List\",\"maxLength\":10,\"split\":[\"\"]}")
  @TestData("{\"kind\":\"List\",\"maxLength\":10,\"split\":[\";\",\";\"]}")
  @TestData("{\"kind\":\"List\",\"maxLength\":10,\"split\":\";\"}")
  @TestData("{\"kind\":\"List\",\"maxLength\":10,\"options\":[]}")
  public refusesAListWireFormThatMakesNoList(text: string): void {
    Assert.throws(() => SettingType.fromJson(JsonReader.parse(text).toJson()), JsonException);
  }

  @TestMethod
  public acceptsOnlyTheValuesOfItsKind(): void {
    const cases: readonly AcceptanceCase[] = [
      new AcceptanceCase(SettingType.boolean(), [true, false], [1, "true", null]),
      new AcceptanceCase(SettingTypeTests.MODES, ["Light", "Dark"], ["System", 1, null]),
      new AcceptanceCase(SettingType.number(12, 18, 0.5), [12, 12.5, 18], [11.5, 18.5, 12.25, "12", null]),
      new AcceptanceCase(SettingType.text(3), [String.empty, "abc"], ["abcd", 3, null]),
      new AcceptanceCase(SettingType.modules(), [[], ["notes", "clock"]], [["notes", "notes"], ["  "], [1], "notes", null]),
      new AcceptanceCase(
        SettingType.keyBindings(),
        [{}, { "notes.create": "Shift+Alt+N", "desktop.closeTab": null }, { "desktop.closeTab": "Mod+W" }],
        [[], null, "Mod+K", { "notes": "Mod+K" }, { "notes.create": "Mod+Ctrl+K" }, { "notes.create": "K" }, { "notes.create": "Mod+C" }, { "notes.create": "Mod+W" }, { "notes.create": 1 }]
      ),
      new AcceptanceCase(SettingType.languages(), [[], ["en-US", "en-GB-oxendict", "sh"]], [["en-US", "en-US"], ["EN-US"], ["en_US"], ["e"], ["en-"], ["en-toolongpart"], [1], "en-US", null]),
      new AcceptanceCase(SettingTypeTests.TEMPLATES, [null], [false, String.empty, {}, []]),
      new AcceptanceCase(SettingType.dynamicChoice(), [String.empty, "example-model", "Light"], [1, null, ["Light"], {}]),
      new AcceptanceCase(SettingType.list(4), [[], ["*.ts"], ["dist", "dist", "a b"]], [["*.log"], [" "], [String.empty], [1], "dist", null, {}])
    ];

    for (const { type, accepted, refused } of cases) {
      Assert.isTrue(accepted.every(t => type.accepts(t)), `${type.kind} accepts ${JSON.stringify(accepted)}`);
      Assert.isTrue(refused.every(t => !type.accepts(t)), `${type.kind} refuses ${JSON.stringify(refused)}`);
    }
  }

  @TestMethod
  @TestData("Dark", true)
  @TestData("Light", false)
  @TestData("Dim", false)
  public hidesOnlyTheValueOfAnOptionThatIsHidden(value: string, isHidden: boolean): void {
    const type = SettingType.choice([new SettingOption("Light", "Light"), new SettingOption("Dark", "Dark", SettingCondition.BrowserModule, true)]);

    Assert.areEqual(isHidden, type.hides(value));
  }

  @TestMethod
  public refusesLimitsThatMakeNoType(): void {
    Assert.throws(() => SettingType.choice([]), ArgumentException);
    Assert.throws(() => SettingType.choice([new SettingOption("Dark", "Dark"), new SettingOption("Dark", "Dim")]), ArgumentException);
    Assert.throws(() => SettingType.number(18, 12, 1), ArgumentException);
    Assert.throws(() => SettingType.number(12, 18, 0), ArgumentException);
    Assert.throws(() => SettingType.number(Number.NaN, 18, 1), ArgumentException);
    Assert.throws(() => SettingType.text(0), ArgumentException);
    Assert.throws(() => SettingType.text(1.5), ArgumentException);
    Assert.throws(() => SettingType.action(QualifiedName.parse("notes.openTemplates"), " "), ArgumentException);
    Assert.throws(() => SettingType.list(0), ArgumentException);
    Assert.throws(() => SettingType.list(10, false, [";", ";"]), ArgumentException);
    Assert.throws(() => SettingType.list(10, false, [String.empty]), ArgumentException);
    Assert.areEqual(SettingKind.Text, SettingType.text(1).kind);
  }

  @TestMethod
  @TestData("{\"kind\":\"Color\"}", "$.kind")
  @TestData("{\"kind\":\"Boolean\",\"options\":[]}", "$.options")
  @TestData("{\"kind\":\"Text\",\"maxLength\":200,\"minimum\":1}", "$.minimum")
  @TestData("{\"kind\":\"Choice\",\"options\":[]}", "$.options")
  @TestData("{\"kind\":\"Choice\",\"options\":[{\"value\":\" \",\"title\":\"Blank\"}]}", "$.options.0.value")
  @TestData("{\"kind\":\"Choice\",\"dynamic\":true,\"options\":[{\"value\":\"Dark\",\"title\":\"Dark\"}]}", "$.dynamic")
  @TestData("{\"kind\":\"Choice\",\"dynamic\":false}", "$.dynamic")
  @TestData("{\"kind\":\"Choice\",\"dynamic\":\"true\"}", "$.dynamic")
  @TestData("{\"kind\":\"Choice\"}", "$.options")
  @TestData("{\"kind\":\"Number\",\"minimum\":18,\"maximum\":12,\"step\":1}", "$.minimum")
  @TestData("{\"kind\":\"Number\",\"minimum\":0,\"maximum\":1,\"step\":0.05,\"display\":\"field\"}", "$.display")
  @TestData("{\"kind\":\"Number\",\"minimum\":0,\"maximum\":1,\"step\":0.05,\"display\":true}", "$.display")
  @TestData("{\"kind\":\"Text\",\"maxLength\":200,\"display\":\"slider\"}", "$.display")
  @TestData("{\"kind\":\"Number\",\"minimum\":0,\"maximum\":100,\"step\":1,\"unlimited\":false}", "$.unlimited")
  @TestData("{\"kind\":\"Number\",\"minimum\":0,\"maximum\":100,\"step\":1,\"unlimited\":\"true\"}", "$.unlimited")
  @TestData("{\"kind\":\"Text\",\"maxLength\":200,\"unlimited\":true}", "$.unlimited")
  @TestData("{\"kind\":\"Text\",\"maxLength\":-1}", "$.maxLength")
  @TestData("{\"kind\":\"Text\",\"maxLength\":200,\"checked\":false}", "$.checked")
  @TestData("{\"kind\":\"Text\",\"maxLength\":200,\"checked\":\"true\"}", "$.checked")
  @TestData("{\"kind\":\"Boolean\",\"checked\":true}", "$.checked")
  @TestData("{\"kind\":\"Action\",\"command\":\"notes.openTemplates\"}", "$.label")
  @TestData("{\"kind\":\"Action\",\"command\":\"notes\",\"label\":\"Open templates\"}", "$.command")
  @TestData("{\"kind\":\"Action\",\"command\":\"notes.openTemplates\",\"label\":\"\"}", "$.label")
  public rejectsAWireTypeThatIsNotOne(text: string, path: string): void {
    Assert.areEqual(path, Assert.throws(() => SettingType.fromJson(JsonReader.parse(text).toJson()), JsonException).path);
  }
}
