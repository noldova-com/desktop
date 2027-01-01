/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { TestBed } from "@angular/core/testing";

import type { JsonValue } from "@noldova/context.json";
import {
  QualifiedName,
  SettingDefinition,
  SettingEntry,
  SettingKey,
  SettingKind,
  SettingLocality,
  SettingMatch,
  SettingOption,
  SettingScope,
  SettingType,
  SettingChange,
  SettingCondition,
  SettingsSnapshot
} from "@noldova/desktop.protocol";

import { ActionNotConfirmedException } from "../../../src/app/exceptions/action-not-confirmed.exception";
import { RuntimeRequestException } from "../../../src/app/exceptions/runtime-request.exception";
import { SettingCheckService } from "../../../src/app/services/setting-check.service";
import { SettingNoteService } from "../../../src/app/services/setting-note.service";
import { SettingsService } from "../../../src/app/services/settings.service";
import { FailureFixture } from "../../fixtures/failure.fixture";
import { PreloadBridgeFixture } from "../../fixtures/preload-bridge.fixture";
import { SettingsFixture } from "../../fixtures/settings.fixture";

describe("SettingsService", () => {
  const mode = QualifiedName.parse("desktop.mode");
  const size = QualifiedName.parse("desktop.panelSize");
  const definitions = [
    new SettingDefinition(mode, "Mode", "Light or dark.", SettingType.text(10), "System", SettingLocality.Shared, [], "Appearance", "Theme"),
    new SettingDefinition(size, "Size", "Text size.", SettingType.number(12, 18, 1), 13, SettingLocality.Device, [], "Appearance", "Text")
  ];
  const snapshot = (modeValue: JsonValue): unknown => ({
    payload: new SettingsSnapshot(definitions, [new SettingEntry(mode, modeValue, modeValue !== "System"), new SettingEntry(size, 13, false)]).toJson()
  });
  const change = (name: QualifiedName, value: JsonValue, scope: SettingScope | null = null, isSet: boolean = true): JsonValue =>
    new SettingChange(new SettingKey(name, scope), value, isSet).toJson();
  let bridge: PreloadBridgeFixture;
  let service: SettingsService;

  beforeEach(() => {
    bridge = PreloadBridgeFixture.install();
    bridge.responses.set("desktop.settings", snapshot("Dark"));
    service = TestBed.inject(SettingsService);
  });

  afterEach(() => PreloadBridgeFixture.remove());

  it("loads the definitions and the values in effect, and reads them by name", async () => {
    const value = service.value("desktop.mode");
    expect([service.definitions().length, value(), service.read("desktop.mode")]).toEqual([0, undefined, undefined]);

    await service.loadAsync();

    expect(service.definitions().map(t => t.name.text)).toEqual(["desktop.mode", "desktop.panelSize"]);
    expect([value(), service.read("desktop.panelSize"), service.read("desktop.other")]).toEqual(["Dark", 13, undefined]);
    expect(["desktop.mode", "desktop.panelSize", "desktop.other"].map(t => service.isSet(t)())).toEqual([true, false, false]);
    expect(bridge.requests).toEqual([["desktop.settings", {}]]);
  });

  it("shows the keys that a setting's title, description and option titles name by a token in the platform's own form, and a token that names no key as written", async () => {
    const send = QualifiedName.parse("desktop.send");
    const options = [new SettingOption("mod", "{key:Mod+Enter}"), new SettingOption("plain", "Enter"), new SettingOption("odd", "{key:Mod+Entr}")];
    const keyed = new SettingDefinition(send, "Send with {key:Mod+Enter}", "{key:Alt+Enter} adds a line.", SettingType.choice(options), "mod", SettingLocality.Shared, [], "Chat", "Composer");
    const texts = (definition: SettingDefinition): readonly string[] => [definition.title, definition.description, ...definition.type.options.map(t => `${t.value}=${t.title}`)];
    bridge.responses.set("desktop.settings", { payload: new SettingsSnapshot([keyed, ...definitions], []).toJson() });

    await service.loadAsync();
    const windows = service.definitions().map(texts);
    bridge.platform = "linux";
    await service.loadAsync();
    const linux = service.definitions().map(texts);
    bridge.platform = "darwin";
    await service.loadAsync();

    const others = [["Mode", "Light or dark."], ["Size", "Text size."]];
    expect(windows).toEqual([["Send with Ctrl+Enter", "Alt+Enter adds a line.", "mod=Ctrl+Enter", "plain=Enter", "odd={key:Mod+Entr}"], ...others]);
    expect(linux).toEqual(windows);
    expect(service.definitions().map(texts)).toEqual([["Send with Cmd+Enter", "Option+Enter adds a line.", "mod=Cmd+Enter", "plain=Enter", "odd={key:Mod+Entr}"], ...others]);
    const [shown, mode, size] = service.definitions();
    expect([shown?.name, shown?.type.kind, shown?.defaultValue, shown?.locality, shown?.page, shown?.group]).toEqual([send, SettingKind.Choice, "mod", SettingLocality.Shared, "Chat", "Composer"]);
    expect([mode?.type, size?.type]).toEqual([definitions[0]?.type, definitions[1]?.type]);
  });

  it("leaves a hidden setting out of the definitions Settings and its search show, while its value, its changes and what its part gives it stay", async () => {
    const tools = QualifiedName.parse("notes.tools");
    const hidden = new SettingDefinition(tools, "Tools", "Lets others read notes.", SettingType.text(10, true), "Off", SettingLocality.Shared, [], "Notes", "Tools", SettingCondition.PermissionsModule);
    const changes: string[] = [];
    bridge.responses.set("desktop.settings", { payload: new SettingsSnapshot([hidden, ...definitions], [new SettingEntry(tools, "On", true)], [tools]).toJson() });
    service.onChanged(t => changes.push(`${t.key.name.text}=${String(t.value)}`));

    await service.loadAsync();
    const loaded = [service.read("notes.tools"), service.isSet("notes.tools")()];
    bridge.publishEvent("desktop.settingsChanged", change(tools, "Off"));

    expect(service.definitions().map(t => t.name.text)).toEqual(["desktop.mode", "desktop.panelSize"]);
    expect([...service.hiddenNames()]).toEqual(["notes.tools"]);
    expect(service.knownDefinitions().map(t => t.shownWith)).toEqual([SettingCondition.PermissionsModule, null, null]);
    expect([...loaded, service.read("notes.tools"), ...changes]).toEqual(["On", true, "Off", "notes.tools=Off"]);
    expect([TestBed.inject(SettingNoteService).isSetting("notes.tools"), TestBed.inject(SettingCheckService).isChecked("notes.tools")]).toEqual([true, true]);
    bridge.responses.set("desktop.settings", { payload: new SettingsSnapshot([hidden], []).toJson() });
    await service.loadAsync();
    expect(service.definitions().map(t => t.name.text)).toEqual(["notes.tools"]);
  });

  it("shows a setting that goes with another's option only while that one is chosen, at once, and keeps its value and the list while others change", async () => {
    const start = QualifiedName.parse("notes.start");
    const page = QualifiedName.parse("notes.page");
    const options = [new SettingOption("Last", "Last"), new SettingOption("Chosen", "Chosen")];
    const choice = new SettingDefinition(start, "Start", "What opens.", SettingType.choice(options), "Last", SettingLocality.Shared, [], "Notes", "Start");
    const chosen = new SettingDefinition(page, "Page", "The page that opens.", SettingType.text(10), "", SettingLocality.Shared, [], "Notes", "Start", null, new SettingMatch(start, "Chosen"));
    const kept = new SettingEntry(page, "a", true);
    const names = (): readonly string[] => service.definitions().map(t => t.name.text);
    bridge.responses.set("desktop.settings", { payload: new SettingsSnapshot([choice, chosen], [new SettingEntry(start, "Last", false), kept]).toJson() });

    await service.loadAsync();
    const before = names();
    bridge.publishEvent("desktop.settingsChanged", change(start, "Chosen"));
    const during = service.definitions();
    bridge.publishEvent("desktop.settingsChanged", change(page, "b"));

    expect([before, during.map(t => t.name.text), service.read("notes.page")]).toEqual([["notes.start"], ["notes.start", "notes.page"], "b"]);
    expect(service.definitions()).toBe(during);
    bridge.publishEvent("desktop.settingsChanged", change(start, "Last", null, false));
    expect([names(), service.read("notes.page"), service.isSet("notes.page")(), service.knownDefinitions().length]).toEqual([["notes.start"], "b", true, 2]);
    bridge.responses.set("desktop.settings", { payload: new SettingsSnapshot([choice, chosen], [new SettingEntry(start, "Chosen", true), kept], [start]).toJson() });
    await service.loadAsync();
    expect(names()).toEqual([]);
  });

  it("shows Blur only while the window opacity is below 100, at once, and neither of the two where the system can't draw a window translucent", async () => {
    const opacity = SettingsFixture.windowOpacity;
    const blur = SettingsFixture.windowBlur;
    const names = (): readonly string[] => service.definitions().map(t => t.name.text);
    bridge.responses.set("desktop.settings", { payload: new SettingsSnapshot([opacity, blur], [new SettingEntry(opacity.name, 100, false), new SettingEntry(blur.name, false, true)]).toJson() });

    await service.loadAsync();
    const opaque = names();
    bridge.publishEvent("desktop.settingsChanged", change(opacity.name, 95));
    const faded = names();
    bridge.publishEvent("desktop.settingsChanged", change(opacity.name, 100));

    expect([opaque, faded, names(), service.read("desktop.windowBlur")]).toEqual([["desktop.windowOpacity"], ["desktop.windowOpacity", "desktop.windowBlur"], ["desktop.windowOpacity"], false]);
    bridge.canBeTranslucent = false;
    bridge.responses.set("desktop.settings", { payload: new SettingsSnapshot([opacity, blur], [new SettingEntry(opacity.name, 60, true), new SettingEntry(blur.name, true, false)]).toJson() });
    await service.loadAsync();
    expect(names()).toEqual([]);
  });

  it("takes a hidden option for the setting's default where another setting goes with it, while the stored value stays for its part", async () => {
    const last = QualifiedName.parse("notes.last");
    const page = QualifiedName.parse("notes.page");
    const tune = QualifiedName.parse("notes.tune");
    const options = [new SettingOption("Page", "A page"), new SettingOption("Close", "Close the window", SettingCondition.BrowserModule, true)];
    const choice = new SettingDefinition(last, "Last note", "What happens then.", SettingType.choice(options), "Page", SettingLocality.Shared, [], "Notes",
      "Start");
    const shown = new SettingDefinition(page, "Page", "The page that opens.", SettingType.text(10), "", SettingLocality.Shared, [], "Notes", "Start", null,
      new SettingMatch(last, "Page"));
    const closing = new SettingDefinition(tune, "Tune", "What plays.", SettingType.text(10), "", SettingLocality.Shared, [], "Notes", "Start", null,
      new SettingMatch(last, "Close"));
    bridge.responses.set("desktop.settings", { payload: new SettingsSnapshot([choice, shown, closing], [new SettingEntry(last, "Close", true)]).toJson() });

    await service.loadAsync();

    expect(service.definitions().map(t => t.name.text)).toEqual(["notes.last", "notes.page"]);
    expect(service.definitions()[0]?.type.options.map(t => [t.shownWith, t.isHidden])).toEqual([[null, false], [SettingCondition.BrowserModule, true]]);
    expect(service.read("notes.last")).toBe("Close");
  });

  it("shows a setting that goes with a switch only while the switch is on", async () => {
    const check = QualifiedName.parse("notes.check");
    const words = QualifiedName.parse("notes.words");
    const toggle = new SettingDefinition(check, "Check", "Checks words.", SettingType.boolean(), true, SettingLocality.Shared, [], "Notes", "Words");
    const shown = new SettingDefinition(words, "Words", "The words it knows.", SettingType.text(10), "", SettingLocality.Shared, [], "Notes", "Words", null,
      new SettingMatch(check, true), ["windows", "macos", "linux"]);
    bridge.responses.set("desktop.settings", { payload: new SettingsSnapshot([toggle, shown], [new SettingEntry(check, true, false)]).toJson() });
    const names = (): string[] => service.definitions().map(t => t.name.text);

    await service.loadAsync();
    const on = [names(), service.definitions()[1]?.platforms];
    bridge.publishEvent("desktop.settingsChanged", new SettingChange(new SettingKey(check), false, true).toJson());
    const off = names();
    bridge.publishEvent("desktop.settingsChanged", new SettingChange(new SettingKey(check), true, false).toJson());

    expect([on, off, names()]).toEqual([[["notes.check", "notes.words"], ["windows", "macos", "linux"]], ["notes.check"], ["notes.check", "notes.words"]]);
  });

  it("sends the items the window edited with the list it saves", async () => {
    await service.setAsync("notes.ignored", ["dist", "logs"], null, ["dist"]);

    expect(bridge.requests).toEqual([["desktop.setSetting", { name: "notes.ignored", value: ["dist", "logs"], base: ["dist"] }]]);
  });

  it("asks the runtime to set and reset a value, for the application or a scope", async () => {
    const scope = new SettingScope(QualifiedName.parse("chat.conversation"), "c1");

    await service.setAsync("desktop.mode", "Light");
    await service.setAsync("chat.sendWithEnter", false, scope);
    await service.resetAsync("desktop.mode");
    await service.resetAsync("chat.sendWithEnter", scope);

    expect(bridge.requests).toEqual([
      ["desktop.setSetting", { name: "desktop.mode", value: "Light" }],
      ["desktop.setSetting", { name: "chat.sendWithEnter", scope: { name: "chat.conversation", id: "c1" }, value: false }],
      ["desktop.resetSetting", { name: "desktop.mode" }],
      ["desktop.resetSetting", { name: "chat.sendWithEnter", scope: { name: "chat.conversation", id: "c1" } }]
    ]);
  });

  it("asks the runtime for a setting's entry, for the application or a scope", async () => {
    const scope = new SettingScope(QualifiedName.parse("chat.conversation"), "c1");
    bridge.responses.set("desktop.readSetting", { payload: new SettingEntry(mode, "Light", true).toJson() });

    const entries = [await service.readAsync("desktop.mode", null), await service.readAsync("desktop.mode", scope)];

    expect(entries).toEqual([new SettingEntry(mode, "Light", true), new SettingEntry(mode, "Light", true)]);
    expect(bridge.requests).toEqual([
      ["desktop.readSetting", { name: "desktop.mode" }],
      ["desktop.readSetting", { name: "desktop.mode", scope: { name: "chat.conversation", id: "c1" } }]
    ]);
  });

  it("rejects a change the runtime did not confirm because the connection ended as an action not confirmed, and passes any other failure on", async () => {
    bridge.responses.set("desktop.setSetting", { failure: { code: "Disconnected", message: "Noldova Desktop Sample is not connected to its runtime." } });
    bridge.responses.set("desktop.resetSetting", { failure: { code: "Unavailable", message: "The runtime did not answer desktop.resetSetting in time." } });

    const set = await service.setAsync("desktop.mode", "Light").catch((error: unknown) => error);
    const reset = await service.resetAsync("desktop.mode").catch((error: unknown) => error);

    expect([set instanceof ActionNotConfirmedException, FailureFixture.of(set, Error).message])
      .toEqual([true, "The runtime did not confirm the change to the setting desktop.mode because the connection to it ended."]);
    expect([reset instanceof RuntimeRequestException, FailureFixture.of(reset, RuntimeRequestException).code]).toEqual([true, "Unavailable"]);
  });

  it("follows changes, keeping only those without a scope as values and whether each is stored, and tells each listener until it stops", async () => {
    await service.loadAsync();
    const isModeSet = service.isSet("desktop.mode");
    const heard: string[] = [];
    const stop = service.onChanged(t => heard.push(`${t.key.name.text}=${String(t.value)}${Object.isNull(t.key.scope) ? String.empty : ` in ${t.key.scope.id}`}`));

    bridge.publishEvent("desktop.settingsChanged", change(mode, "Light"));
    bridge.publishEvent("desktop.settingsChanged", change(mode, "Dark", new SettingScope(QualifiedName.parse("chat.conversation"), "c1")));
    bridge.publishEvent("desktop.notifications", { notifications: [] });
    stop();
    bridge.publishEvent("desktop.settingsChanged", change(size, 15));
    const wasModeSet = isModeSet();
    bridge.publishEvent("desktop.settingsChanged", change(mode, "System", null, false));

    expect(heard).toEqual(["desktop.mode=Light", "desktop.mode=Dark in c1"]);
    expect([service.read("desktop.mode"), service.read("desktop.panelSize")]).toEqual(["System", 15]);
    expect([wasModeSet, isModeSet(), service.isSet("desktop.panelSize")()]).toEqual([true, false, true]);
  });

  it("keeps a change that arrives during a load over the loaded value, and ignores a load that a later one overtook", async () => {
    let answerFirst: (value: unknown) => void = () => undefined;
    bridge.responses.set("desktop.settings", new Promise(resolve => answerFirst = resolve));
    const first = service.loadAsync();
    bridge.responses.set("desktop.settings", snapshot("System"));
    const second = service.loadAsync();
    bridge.publishEvent("desktop.settingsChanged", change(size, 16));

    await second;
    answerFirst(snapshot("Dark"));
    await first;

    expect([service.read("desktop.mode"), service.read("desktop.panelSize")]).toEqual(["System", 16]);
    bridge.responses.set("desktop.settings", snapshot("Light"));
    await service.loadAsync();
    expect([service.read("desktop.mode"), service.read("desktop.panelSize")]).toEqual(["Light", 13]);
  });
});
