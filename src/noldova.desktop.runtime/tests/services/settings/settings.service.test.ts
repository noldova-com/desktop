/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader, type JsonValue } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import {
  FailureCode,
  KeyChord,
  QualifiedName,
  type SettingChange,
  SettingDefinition,
  SettingKey,
  SettingLocality,
  SettingOption,
  SettingScope,
  SettingType,
  SettingValue
} from "@noldova/desktop.protocol";
import {
  SettingNeedsDeviceException, SettingScopeNotAllowedException, SettingsService, SettingUnknownException, SettingValueInvalidException
} from "@noldova/desktop.runtime";

import { SettingsFixture } from "../../fixtures/settings.fixture.js";

@TestClass
export class SettingsServiceTests {
  private static readonly SEND: QualifiedName = QualifiedName.parse("chat.sendWithEnter");
  private static readonly QUIET: QualifiedName = QualifiedName.parse("chat.quiet");
  private static readonly CONVERSATION: QualifiedName = QualifiedName.parse("chat.conversation");
  private static readonly PROJECT: QualifiedName = QualifiedName.parse("projects.project");
  private static readonly DEFINITIONS: readonly SettingDefinition[] = [
    new SettingDefinition(SettingsServiceTests.SEND, "Send with Enter", "Sends on Enter.", SettingType.boolean(), true, SettingLocality.Shared,
      [SettingsServiceTests.CONVERSATION, SettingsServiceTests.PROJECT], "Chat", "Composer"),
    new SettingDefinition(SettingsServiceTests.QUIET, "Quiet", "Holds back sounds.", SettingType.boolean(), false, SettingLocality.Device, [], "Chat", "Sounds")
  ];
  private static readonly KINDS: readonly (readonly [SettingDefinition, JsonValue, JsonValue])[] = [
    [new SettingDefinition(QualifiedName.parse("chat.mode"), "Mode", "Picks the mode.", SettingType.choice([new SettingOption("system", "System"), new SettingOption("dark", "Dark")]), "system",
      SettingLocality.Shared, [], "Chat", "Look"), "dark", "system"],
    [new SettingDefinition(QualifiedName.parse("chat.sounds"), "Sounds", "Plays sounds.", SettingType.boolean(), true, SettingLocality.Shared, [], "Chat", "Look"), false, true],
    [new SettingDefinition(QualifiedName.parse("chat.volume"), "Volume", "Sets the volume.", SettingType.number(0, 10, 1), 5, SettingLocality.Shared, [], "Chat", "Look"), 7, 5],
    [new SettingDefinition(QualifiedName.parse("chat.limit"), "Limit", "Sets the limit.", SettingType.number(0, 10, 1, false, true), null, SettingLocality.Shared, [], "Chat", "Look"), 7, null],
    [new SettingDefinition(QualifiedName.parse("chat.nickname"), "Nickname", "Names you.", SettingType.text(20), "guest", SettingLocality.Shared, [], "Chat", "Look"), "ana", "guest"],
    [new SettingDefinition(QualifiedName.parse("chat.muted"), "Muted", "Lists modules.", SettingType.modules(), ["chat", "mail"], SettingLocality.Shared, [], "Chat", "Look"), ["chat"], ["chat", "mail"]],
    [new SettingDefinition(QualifiedName.parse("chat.keys"), "Keys", "Binds keys.", SettingType.keyBindings(), {}, SettingLocality.Shared, [], "Chat", "Look"),
      { "chat.send": "Mod+Enter", "desktop.closeTab": null }, {}]
  ];

  @TestMethod
  public async keepsPairsAfterAnOlderVersionResetsAndSkipsOnlyAnUnreadablePair(): Promise<void> {
    const name = QualifiedName.parse("desktop.keyBindings");
    const definition = new SettingDefinition(name, "Keys", "Binds keys.", SettingType.keyBindings(), {}, SettingLocality.Shared, [], "Keyboard", "Keys");
    await using settings = await SettingsFixture.createAsync([definition]);
    const key = new SettingKey(name);
    await settings.service.write(new SettingValue(key, { "notes.edit": "F6" }));
    await settings.service.write(new SettingValue(key, { "notes.edit": "Mod+E D" }));
    const pairs = { "notes.edit": "broken", "notes.new": "Mod+E N" };
    settings.database.run("UPDATE setting_values SET value = ? WHERE name = ? AND scope_name = ''", JSON.stringify(pairs), "desktop.keyBindings:pairs");
    const again = new SettingsService(settings.database, [definition], settings.diagnostics);
    const keys = { "notes.edit": "F6", "notes.new": "Mod+E N" };
    Assert.areEqual(JSON.stringify(keys), JSON.stringify(again.read(key)));
    Assert.isTrue(settings.diagnostics.text.includes("desktop.keyBindings"));
    await again.write(new SettingValue(key, { ...keys, "notes.close": "F8" }));
    Assert.areEqual(JSON.stringify(pairs), String(settings.database.readAll("SELECT value FROM setting_values WHERE name = 'desktop.keyBindings:pairs' AND scope_name = ''")[0]?.["value"]));
    settings.database.run("DELETE FROM setting_values WHERE name = ?", name.text);
    const restored = new SettingsService(settings.database, [definition], settings.diagnostics);
    Assert.areEqual('{"notes.new":"Mod+E N"}', JSON.stringify(restored.read(key)));
    Assert.isTrue(restored.snapshot(null).entries.some(t => t.isSet));
    await restored.write(new SettingValue(key, {}, restored.read(key)));
    Assert.areEqual('{"notes.edit":"broken"}', String(settings.database.readAll("SELECT value FROM setting_values WHERE name = 'desktop.keyBindings:pairs' AND scope_name = ''")[0]?.["value"]));
    await restored.reset(key);
    Assert.areEqual(0, settings.database.readAll("SELECT name FROM setting_values WHERE scope_name = ''").length);
  }

  @TestMethod
  public async keepsTwoPressKeysOutOfTheMapReadByOlderVersions(): Promise<void> {
    const name = QualifiedName.parse("desktop.keyBindings");
    const definition = new SettingDefinition(name, "Keys", "Binds keys.", SettingType.keyBindings(), {}, SettingLocality.Shared, [], "Keyboard", "Keys");
    await using settings = await SettingsFixture.createAsync([definition]);
    const key = new SettingKey(name);
    await settings.service.write(new SettingValue(key, { "notes.edit": "F6" }));
    const bindings = { "notes.new": "Mod+N", "notes.remove": null, "notes.edit": "Mod+E D" };
    await settings.service.write(new SettingValue(key, bindings));

    const rows = settings.database.readAll("SELECT name, value FROM setting_values WHERE scope_name = ''");
    const legacy = JsonReader.parse(String(rows.find(t => t["name"] === name.text)?.["value"])).toJson();
    Assert.isTrue(Object.entries(legacy).every(([command, text]) => !Object.isNull(QualifiedName.find(command))
      && (Object.isNull(text) || (Object.isString(text) && KeyChord.find(text)?.canBind(QualifiedName.parse(command)) === true))));
    Assert.areEqual('{"notes.new":"Mod+N","notes.remove":null,"notes.edit":"F6"}', JSON.stringify(legacy));
    Assert.areEqual(JSON.stringify(bindings), JSON.stringify(settings.service.read(key)));
    settings.database.run("UPDATE setting_values SET value = ? WHERE name = ? AND scope_name = ''", JSON.stringify({ ...legacy, "notes.new": "F8" }), name.text);
    const again = new SettingsService(settings.database, [definition], settings.diagnostics);
    Assert.areEqual(JSON.stringify({ ...bindings, "notes.new": "F8" }), JSON.stringify(again.read(key)));
    await again.write(new SettingValue(key, { ...legacy, "notes.edit": "F7" }));
    Assert.areEqual(1, settings.database.readAll("SELECT name FROM setting_values WHERE scope_name = ''").length);
    await again.write(new SettingValue(key, bindings));
    await again.reset(key);
    Assert.areEqual(0, settings.database.readAll("SELECT name FROM setting_values WHERE scope_name = ''").length);
  }

  @TestMethod
  public async keepsAPairAndAnotherWindowsSingleKeyInTheirOwnRows(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceTests.KINDS.map(([definition]) => definition));
    const key = new SettingKey(QualifiedName.parse("chat.keys"));
    const base = { "chat.send": "F6", "chat.close": "F7" };
    await settings.service.write(new SettingValue(key, base));

    const first = new SettingValue(key, { ...base, "chat.send": "Mod+E D" }, base);
    const second = new SettingValue(key, { ...base, "chat.close": "F8" }, base);
    await Promise.all([settings.service.write(first), settings.service.write(second)]);

    Assert.areEqual(JSON.stringify({ "chat.send": "Mod+E D", "chat.close": "F8" }), JSON.stringify(settings.service.read(key)));
    Assert.areEqual(JSON.stringify({ ...base, "chat.close": "F8" }), String(settings.database.readAll("SELECT value FROM setting_values WHERE name = 'chat.keys' AND scope_name = ''")[0]?.["value"]));
  }

  @TestMethod
  public async keepsShortcutEditsFromTwoWindowsThatReadTheSameBindings(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceTests.KINDS.map(([definition]) => definition));
    const key = new SettingKey(QualifiedName.parse("chat.keys"));
    const base = { "chat.send": "Mod+Enter", "desktop.closeTab": "Mod+W" };
    await settings.service.write(new SettingValue(key, base));

    const first = new SettingValue(key, { ...base, "chat.send": "F7" }, base);
    const second = new SettingValue(key, { ...base, "desktop.closeTab": null }, base);
    await Promise.all([settings.service.write(first), settings.service.write(second)]);

    const expected = JSON.stringify({ "chat.send": "F7", "desktop.closeTab": null });
    Assert.areEqual(expected, JSON.stringify(settings.service.read(key)));
    Assert.areEqual(expected, String(settings.database.readAll("SELECT value FROM setting_values WHERE scope_name = ''")[0]?.["value"]));
  }

  @TestMethod
  public async resetsOneShortcutWithoutRemovingTheOneAddedInAnotherWindow(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceTests.KINDS.map(([definition]) => definition));
    const key = new SettingKey(QualifiedName.parse("chat.keys"));
    const base = { "chat.send": "F7" };
    await settings.service.write(new SettingValue(key, base));
    await settings.service.write(new SettingValue(key, { ...base, "chat.close": null }, base));

    await settings.service.write(new SettingValue(key, {}, base));

    Assert.areEqual(JSON.stringify({ "chat.close": null }), JSON.stringify(settings.service.read(key)));
    Assert.throws(() => settings.service.write(new SettingValue(key, { "chat.send": "not a key" }, {})), SettingValueInvalidException);
  }

  @TestMethod
  public async refusesAnInvalidBaseAndAnEditOfAScalarSetting(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceTests.DEFINITIONS);
    const key = new SettingKey(SettingsServiceTests.SEND);

    for (const base of ["yes", true])
      Assert.throws(() => settings.service.write(new SettingValue(key, false, base)), SettingValueInvalidException);

    Assert.areEqual(true, settings.service.read(key));
  }

  @TestMethod
  public async readsTheDefaultUntilAValueIsSetAndAgainAfterAReset(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceTests.DEFINITIONS);
    const key = new SettingKey(SettingsServiceTests.SEND);
    const changes: string[] = [];
    settings.service.onChanged(t => changes.push(JSON.stringify(t.toJson())));

    const before = settings.service.read(key);
    settings.service.write(new SettingValue(key, false));
    const set = settings.service.read(key);
    const entry = settings.service.snapshot(null).entries.find(t => t.name.text === SettingsServiceTests.SEND.text);
    settings.service.reset(key);

    Assert.areEqual("true,false,true", [before, set, settings.service.read(key)].join(","));
    Assert.areEqual("false,true", [entry?.value, entry?.isSet].join(","));
    Assert.areEqual(JSON.stringify(["{\"name\":\"chat.sendWithEnter\",\"value\":false,\"isSet\":true}", "{\"name\":\"chat.sendWithEnter\",\"value\":true,\"isSet\":false}"]), JSON.stringify(changes));
    Assert.isFalse(settings.service.snapshot(null).entries.some(t => t.isSet));
  }

  @TestMethod
  public async readsAStoredUnlimitedAsNullAndNeverAsTheDefault(): Promise<void> {
    const name = QualifiedName.parse("chat.handOffs");
    const definition = new SettingDefinition(name, "Hand-offs", "Limits hand-offs.", SettingType.number(0, 100, 1, false, true), 4, SettingLocality.Shared,
      [SettingsServiceTests.CONVERSATION], "Chat", "Replies");
    await using settings = await SettingsFixture.createAsync([definition]);
    const key = new SettingKey(name);
    const scoped = new SettingKey(name, new SettingScope(SettingsServiceTests.CONVERSATION, "c1"));
    const changes: string[] = [];
    settings.service.onChanged(t => changes.push(JSON.stringify(t.toJson())));

    settings.service.write(new SettingValue(key, null));
    const entry = settings.service.readEntry(key);
    const listed = settings.service.snapshot(null).entries.find(t => t.name.text === name.text);
    const inherited = settings.service.readEntry(scoped);
    settings.service.write(new SettingValue(scoped, 4));
    const own = settings.service.read(scoped);

    Assert.areEqual("[null,null,true,null,true,null,false,4]",
      JSON.stringify([settings.service.read(key), entry.value, entry.isSet, listed?.value, listed?.isSet, inherited.value, inherited.isSet, own]));
    Assert.areEqual("{\"name\":\"chat.handOffs\",\"value\":null,\"isSet\":true}", changes[0]);
  }

  @TestMethod
  public async readsTheDefaultForAStoredNullOfASettingThatMayNotBeUnlimited(): Promise<void> {
    const volume = new SettingDefinition(QualifiedName.parse("chat.volume"), "Volume", "Sets the volume.", SettingType.number(0, 10, 1), 5, SettingLocality.Shared, [], "Chat", "Look");
    const clear = new SettingDefinition(QualifiedName.parse("chat.clearHistory"), "Clear history", "Clears the history.", SettingType.action(QualifiedName.parse("chat.clear"), "Clear"), null,
      SettingLocality.Shared, [], "Chat", "Look");
    await using settings = await SettingsFixture.createAsync([volume, clear]);
    for (const definition of [volume, clear])
      settings.database.run("INSERT INTO setting_values (name, scope_name, scope_id, device, value) VALUES (?, '', '', '', ?)", definition.name.text, "null");
    const service = new SettingsService(settings.database, [volume, clear], settings.diagnostics);

    const read = [volume, clear].map(t => service.readEntry(new SettingKey(t.name)));

    Assert.areEqual("[[5,false],[null,true]]", JSON.stringify(read.map(t => [t.value, t.isSet])));
  }

  @TestMethod
  public async treatsSettingTheDefaultAsAResetForEveryKindOfValue(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceTests.KINDS.map(([definition]) => definition));
    const changes: string[] = [];
    settings.service.onChanged(t => changes.push(JSON.stringify(t.toJson())));
    const stored = (definition: SettingDefinition): boolean => settings.service.snapshot(null).entries.find(t => t.name.text === definition.name.text)?.isSet ?? false;

    for (const [definition, other, standard] of SettingsServiceTests.KINDS) {
      const key = new SettingKey(definition.name);
      settings.service.write(new SettingValue(key, other));
      Assert.isTrue(stored(definition));
      settings.service.write(new SettingValue(key, JsonReader.parseValue(JSON.stringify(standard))));

      Assert.isFalse(stored(definition));
      Assert.areEqual(JSON.stringify(standard), JSON.stringify(settings.service.read(key)));
      Assert.areEqual(JSON.stringify({ name: definition.name.text, value: standard, isSet: false }), changes.at(-1));
    }
    Assert.isFalse(settings.service.snapshot(null).entries.some(t => t.isSet));
    await settings.database.shellSaves.settledAsync();
    Assert.areEqual(0, settings.database.readAll("SELECT name FROM setting_values WHERE scope_name = ''").length);
    Assert.areEqual(14, changes.length);

    const mode = SettingsServiceTests.KINDS[0]?.[0];
    if (Object.isUndefined(mode))
      throw new Error("No setting.");
    const later = new SettingsService(settings.database, [new SettingDefinition(mode.name, mode.title, mode.description, mode.type, "dark", mode.locality, [], mode.page, mode.group)], settings.diagnostics);
    Assert.areEqual("dark", later.read(new SettingKey(mode.name)));
  }

  @TestMethod
  public async keepsADefaultWrittenToAScopeWhoseEnclosingScopeHoldsAnotherValue(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceTests.DEFINITIONS);
    const conversation = new SettingScope(SettingsServiceTests.CONVERSATION, "c1");
    const project = new SettingScope(SettingsServiceTests.PROJECT, "p1");
    const key = new SettingKey(SettingsServiceTests.SEND, conversation);
    const changes: SettingChange[] = [];
    settings.service.setScopeParent(conversation, project);
    settings.service.write(new SettingValue(new SettingKey(SettingsServiceTests.SEND, project), false));
    settings.service.onChanged(t => changes.push(t));

    settings.service.write(new SettingValue(key, true));
    settings.service.write(new SettingValue(new SettingKey(SettingsServiceTests.SEND, project), true));
    settings.service.write(new SettingValue(key, true));

    Assert.areEqual("true,true", [settings.service.read(key), changes[0]?.isSet].join(","));
    Assert.areEqual("false", String(changes.at(-1)?.isSet));
  }

  @TestMethod
  public async keepsADeviceSettingForEachDeviceAndAsksForOne(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceTests.DEFINITIONS);
    const quiet = (device: string | null): SettingKey => new SettingKey(SettingsServiceTests.QUIET, null, device);

    settings.service.write(new SettingValue(quiet("d1"), true));
    settings.service.write(new SettingValue(quiet("d2"), true));
    settings.service.write(new SettingValue(quiet("d3"), true));
    settings.service.write(new SettingValue(quiet("d3"), false));
    const missing = Assert.throws(() => settings.service.write(new SettingValue(quiet(null), true)), SettingNeedsDeviceException);
    const scoped = Assert.throws(() => settings.service.write(new SettingValue(new SettingKey(SettingsServiceTests.QUIET, new SettingScope(SettingsServiceTests.CONVERSATION, "c1"), "d1"), true)),
      SettingScopeNotAllowedException);

    Assert.areEqual("true,true,false,false", [quiet("d1"), quiet("d2"), quiet("d3"), quiet(null)].map(t => settings.service.read(t)).join(","));
    Assert.areEqual("d1=true,d2=true", [...settings.service.readDevices(SettingsServiceTests.QUIET)].map(([device, value]) => `${device}=${String(value)}`).join(","));
    Assert.areEqual("true,false", [settings.service.snapshot("d1"), settings.service.snapshot(null)].map(t => t.entries.find(u => u.name.text === SettingsServiceTests.QUIET.text)?.value).join(","));
    Assert.areEqual(`${FailureCode.InvalidParams},${FailureCode.InvalidParams}`, [missing.failure.code, scoped.failure.code].join(","));
  }

  @TestMethod
  public async keepsOneSharedValueWhateverDeviceAWriteNames(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceTests.DEFINITIONS);
    const changes: SettingChange[] = [];
    settings.service.onChanged(t => changes.push(t));

    settings.service.write(new SettingValue(new SettingKey(SettingsServiceTests.SEND, null, "d1"), false));

    Assert.areEqual(false, settings.service.read(new SettingKey(SettingsServiceTests.SEND, null, "d2")));
    Assert.isNull(changes[0]?.key.device);
  }

  @TestMethod
  public async readsAFixedSettingAsItsDefaultWhateverIsStoredAndKeepsWhatIsStored(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceTests.DEFINITIONS);
    const scope = new SettingScope(SettingsServiceTests.CONVERSATION, "c1");
    const send = new SettingKey(SettingsServiceTests.SEND);
    const scoped = new SettingKey(SettingsServiceTests.SEND, scope);
    const quiet = new SettingKey(SettingsServiceTests.QUIET, null, "d1");
    for (const write of [new SettingValue(send, false), new SettingValue(scoped, false), new SettingValue(quiet, true)])
      await settings.service.write(write);
    const fixed = new SettingsService(settings.database, SettingsServiceTests.DEFINITIONS, settings.diagnostics, [], [SettingsServiceTests.SEND, SettingsServiceTests.QUIET]);
    const changes: SettingChange[] = [];
    fixed.onChanged(t => changes.push(t));

    fixed.useDevice("d1");
    const failures = [await fixed.write(new SettingValue(send, false)), await fixed.write(new SettingValue(quiet, true)), await fixed.reset(send), await fixed.reset(quiet)];
    const read = [send, scoped, quiet].map(t => fixed.read(t));
    const entries = [send, scoped, quiet].map(t => fixed.readEntry(t).isSet);
    const snapshot = fixed.snapshot("d1").entries.map(t => `${String(t.value)} ${t.isSet}`);
    const devices = fixed.readDevices(SettingsServiceTests.QUIET).size;
    const free = new SettingsService(settings.database, SettingsServiceTests.DEFINITIONS, settings.diagnostics);

    Assert.areEqual("true,true,false", read.join());
    Assert.areEqual("false,false,false", entries.join());
    Assert.areEqual("true false,false false", snapshot.join());
    Assert.areEqual("0 0", `${devices} ${changes.length}`);
    Assert.isTrue(failures.every(t => Object.isNull(t)));
    Assert.throws(() => fixed.write(new SettingValue(send, "no")), SettingValueInvalidException);
    Assert.areEqual("false,false,true", [send, scoped, quiet].map(t => free.read(t)).join());
  }

  @TestMethod
  public async resolvesAScopeThroughItsEnclosingScopesThenTheApplication(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceTests.DEFINITIONS);
    const conversation = new SettingScope(SettingsServiceTests.CONVERSATION, "c1");
    const project = new SettingScope(SettingsServiceTests.PROJECT, "p1");
    const read = (): string => String(settings.service.read(new SettingKey(SettingsServiceTests.SEND, conversation)));
    const results: string[] = [read()];

    settings.service.setScopeParent(conversation, project);
    settings.service.write(new SettingValue(new SettingKey(SettingsServiceTests.SEND, project), false));
    results.push(read());
    settings.service.write(new SettingValue(new SettingKey(SettingsServiceTests.SEND, conversation), true));
    results.push(read());
    settings.service.removeScope(conversation);
    results.push(read());
    settings.service.setScopeParent(conversation, null);
    results.push(read());

    Assert.areEqual("true,false,true,true,true", results.join(","));
  }

  @TestMethod
  public async readsTheEntryForAKeyThroughItsEnclosingScopesAndSaysWhetherTheKeyItselfHoldsIt(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceTests.DEFINITIONS);
    const conversation = new SettingScope(SettingsServiceTests.CONVERSATION, "c1");
    const project = new SettingScope(SettingsServiceTests.PROJECT, "p1");
    const read = (key: SettingKey): string => {
      const entry = settings.service.readEntry(key);
      return `${entry.name.text}=${String(entry.value)}/${String(entry.isSet)}`;
    };
    const send = new SettingKey(SettingsServiceTests.SEND, conversation);
    settings.service.setScopeParent(conversation, project);
    const results: string[] = [read(send)];

    settings.service.write(new SettingValue(new SettingKey(SettingsServiceTests.SEND), false));
    results.push(read(send), read(new SettingKey(SettingsServiceTests.SEND)));
    settings.service.write(new SettingValue(new SettingKey(SettingsServiceTests.SEND, project), true));
    results.push(read(send));
    settings.service.write(new SettingValue(send, false));
    results.push(read(send));
    settings.service.write(new SettingValue(new SettingKey(SettingsServiceTests.QUIET, null, "d1"), true));
    results.push(read(new SettingKey(SettingsServiceTests.QUIET, null, "d1")), read(new SettingKey(SettingsServiceTests.QUIET, null, "d2")));

    Assert.areEqual([
      "chat.sendWithEnter=true/false", "chat.sendWithEnter=false/false", "chat.sendWithEnter=false/true", "chat.sendWithEnter=true/false",
      "chat.sendWithEnter=false/true", "chat.quiet=true/true", "chat.quiet=false/false"
    ].join(","), results.join(","));
    Assert.areEqual("NotFound,InvalidParams,InvalidParams", [
      Assert.throws(() => settings.service.readEntry(new SettingKey(QualifiedName.parse("chat.speed"))), SettingUnknownException),
      Assert.throws(() => settings.service.readEntry(new SettingKey(SettingsServiceTests.SEND, new SettingScope(QualifiedName.parse("chat.thread"), "t1"))), SettingScopeNotAllowedException),
      Assert.throws(() => settings.service.readEntry(new SettingKey(SettingsServiceTests.QUIET)), SettingNeedsDeviceException)
    ].map(t => t.failure.code).join(","));
  }

  @TestMethod
  public async stopsAtAScopeCycleAndSkipsScopesASettingDoesNotList(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceTests.DEFINITIONS);
    const conversation = new SettingScope(SettingsServiceTests.CONVERSATION, "c1");
    const thread = new SettingScope(QualifiedName.parse("chat.thread"), "t1");
    settings.service.setScopeParent(conversation, thread);
    await settings.service.setScopeParent(thread, conversation);
    settings.database.run("INSERT INTO setting_values (name, scope_name, scope_id, device, value) VALUES (?, ?, ?, ?, ?)", SettingsServiceTests.SEND.text, "chat.thread", "t1", String.empty, "false");
    const service = new SettingsService(settings.database, SettingsServiceTests.DEFINITIONS, settings.diagnostics);

    Assert.areEqual(true, service.read(new SettingKey(SettingsServiceTests.SEND, conversation)));
  }

  @TestMethod
  public async refusesAnUnknownSettingAValueItsTypeRefusesAndAScopeItDoesNotList(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceTests.DEFINITIONS);
    const unknown = QualifiedName.parse("chat.speed");
    const thread = new SettingScope(QualifiedName.parse("chat.thread"), "t1");

    const failures = [
      Assert.throws(() => settings.service.read(new SettingKey(unknown)), SettingUnknownException),
      Assert.throws(() => settings.service.readDevices(unknown), SettingUnknownException),
      Assert.throws(() => settings.service.write(new SettingValue(new SettingKey(SettingsServiceTests.SEND), "yes")), SettingValueInvalidException),
      Assert.throws(() => settings.service.reset(new SettingKey(SettingsServiceTests.SEND, thread)), SettingScopeNotAllowedException),
      Assert.throws(() => settings.service.read(new SettingKey(SettingsServiceTests.SEND, thread)), SettingScopeNotAllowedException),
      Assert.throws(() => settings.service.read(new SettingKey(SettingsServiceTests.QUIET, thread, "d1")), SettingScopeNotAllowedException)
    ];

    Assert.areEqual("NotFound,NotFound,InvalidParams,InvalidParams,InvalidParams,InvalidParams", failures.map(t => t.failure.code).join(","));
    Assert.areEqual("No setting named chat.speed is declared.", failures[0]?.message);
    Assert.areEqual("The setting chat.sendWithEnter does not list the scope chat.thread.", failures[4]?.message);
    Assert.areEqual("The setting chat.quiet does not list the scope chat.thread.", failures[5]?.message);
  }

  @TestMethod
  public async takesAnyStringForADynamicChoiceAndReadsItBack(): Promise<void> {
    const model = QualifiedName.parse("chat.model");
    const definition = new SettingDefinition(model, "Model", "Picks the model.", SettingType.dynamicChoice(), String.empty, SettingLocality.Shared, [], "Chat", "Defaults");
    await using settings = await SettingsFixture.createAsync([definition]);
    const key = new SettingKey(model);

    const before = settings.service.read(key);
    settings.service.write(new SettingValue(key, "large-2"));
    const written = settings.service.read(key);
    const refused = Assert.throws(() => settings.service.write(new SettingValue(key, 2)), SettingValueInvalidException);

    Assert.areEqual(JSON.stringify([String.empty, "large-2", "InvalidParams", "large-2"]), JSON.stringify([before, written, refused.failure.code, settings.service.read(key)]));
  }

  @TestMethod
  public async ignoresAndReportsOnceAStoredValueThatNoLongerFits(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceTests.DEFINITIONS);
    const insert = (name: QualifiedName, device: string, value: string): void => {
      settings.database.run("INSERT INTO setting_values (name, scope_name, scope_id, device, value) VALUES (?, '', '', ?, ?)", name.text, device, value);
    };
    insert(SettingsServiceTests.SEND, String.empty, "\"yes\"");
    insert(SettingsServiceTests.QUIET, "d1", "{not json");
    insert(SettingsServiceTests.QUIET, "d2", "true");
    const service = new SettingsService(settings.database, SettingsServiceTests.DEFINITIONS, settings.diagnostics);

    const shared = service.read(new SettingKey(SettingsServiceTests.SEND));
    service.read(new SettingKey(SettingsServiceTests.SEND));
    const devices = [...service.readDevices(SettingsServiceTests.QUIET).keys()];

    Assert.areEqual(true, shared);
    Assert.areEqual("d2", devices.join(","));
    Assert.areEqual(2, settings.diagnostics.text.split("\n").filter(t => t.length > 0).length);
    Assert.isTrue(settings.diagnostics.text.includes("The stored value of the setting chat.sendWithEnter for the scope \"\" and device \"\" no longer fits"));
  }

  @TestMethod
  public async stopsTellingAListenerOnceItIsDisposed(): Promise<void> {
    await using settings = await SettingsFixture.createAsync(SettingsServiceTests.DEFINITIONS);
    const changes: SettingChange[] = [];
    const listening = settings.service.onChanged(t => changes.push(t));

    settings.service.write(new SettingValue(new SettingKey(SettingsServiceTests.SEND), false));
    listening[Symbol.dispose]();
    settings.service.write(new SettingValue(new SettingKey(SettingsServiceTests.SEND), true));

    Assert.areEqual(1, changes.length);
    Assert.areEqual("chat.sendWithEnter", settings.service.define(SettingsServiceTests.SEND).name.text);
  }
}
