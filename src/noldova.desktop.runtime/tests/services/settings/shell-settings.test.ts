/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { JsonReader, type JsonValue } from "@noldova/context.json";
import { QualifiedName, Request, SettingKey, SettingValue, SettingsQuery, SettingsSnapshot, ShellMethods } from "@noldova/desktop.protocol";
import { ProductInfo, RuntimeBuild, SettingsService, ShellSettings } from "@noldova/desktop.runtime";

import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { ModuleSourceFixture } from "../../fixtures/module-source.fixture.js";
import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";
import { SettingsFixture } from "../../fixtures/settings.fixture.js";

@TestClass
export class ShellSettingsTests {
  private static readonly UPDATES: string = "When this device looks for a newer version. It downloads by itself, and you choose when to install it.";
  private static readonly BASE: readonly string[] = [
    "desktop.timeFormat", "desktop.dateTimeFormat", "desktop.theme", "desktop.mode", "desktop.interfaceFont", "desktop.codeFont", "desktop.panelSize", "desktop.doNotDisturb",
    "desktop.windowOpacity", "desktop.windowBlur", "desktop.keyBindings", "desktop.updateChecks"
  ];
  private static readonly PART: string = "export class RuntimePart { async activateAsync() {} async deactivateAsync() {} }";

  @TestMethod
  public declaresTheShellsSettingsInOrderWithTheirDefaultsWhereEachIsKeptAndTheModesInOrder(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await fixture.startAsync(30_000, await fixture.writeModulesAsync([]));
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      const snapshot = SettingsSnapshot.fromJson((await RuntimeHostFixture.callAsync(connection, "main:1", ShellMethods.settings, new SettingsQuery("d1").toJson())).payload);

      Assert.areEqual(`desktop.timeFormat,desktop.dateTimeFormat,desktop.theme,desktop.mode,desktop.interfaceFont,desktop.codeFont,desktop.panelSize,desktop.messageSize,desktop.codeSize,desktop.tabsSide,desktop.leftDockStyle,desktop.rightDockStyle,desktop.menuBar,desktop.viewPanels,desktop.previewTabs,desktop.recentCommandCount,desktop.spellCheck,desktop.spellCheckLanguages,desktop.doNotDisturb,desktop.mutedModules,desktop.trayIcon,${process.platform === "darwin" ? "desktop.hideDockWithoutWindows," : ""}desktop.keepTerminalsOnQuit,desktop.keyBindings,desktop.updateChecks`,
        snapshot.definitions.map(t => t.name.text).join(","));
      Assert.areEqual(
        `"h:mm a" Shared,"MMM d, yyyy, h:mm a" Shared,"desktop.default" Shared,"System" Shared,"Noldova" Device,"Noldova" Device,13 Device,13 Device,12 Device,"Top" Shared,"Tabs" Shared,"Tabs" Shared,"Inline" Shared,"Submenu" Shared,true Shared,5 Shared,true Shared,[] Device,false Device,[] Shared,${process.platform !== "darwin"} Device,${process.platform === "darwin" ? "false Device," : ""}false Device,{} Shared,"Automatic" Device`,
        snapshot.definitions.map(t => `${JSON.stringify(t.defaultValue)} ${t.locality}`).join(","));
      Assert.areEqual("Text 64 General Date and time,Text 64 General Date and time",
        snapshot.definitions.filter(t => t.name.text.endsWith("Format")).map(t => `${t.type.kind} ${String(t.type.maxLength)} ${t.page} ${t.group}`).join(","));
      Assert.areEqual(
        "Used where only the time shows. Letters: yyyy yy MMMM MMM MM M dd d EEEE EEE HH H hh h mm ss a; punctuation and spaces stay, and other text goes in single quotes, as in 'at' HH:mm.|" +
          "Used where the date shows too. Same letters.",
        snapshot.definitions.filter(t => t.name.text.endsWith("Format")).map(t => t.description).join("|"));
      Assert.areEqual("Boolean Spelling,Languages Spelling", snapshot.definitions.filter(t => t.name.text.startsWith("desktop.spellCheck")).map(t => `${t.type.kind} ${t.group}`).join(","));
      Assert.areEqual(process.platform === "darwin" ? "desktop.menuBar" : String.empty, snapshot.hidden.map(t => t.text).join(","));
      Assert.areEqual("About Updates", snapshot.definitions.filter(t => t.name.text === "desktop.updateChecks").map(t => `${t.page} ${t.group}`).join(","));
      Assert.areEqual("Top On top,Panel In a panel", snapshot.definitions.find(t => t.name.text === "desktop.tabsSide")?.type.options.map(t => `${t.value} ${t.title}`).join(","));
      Assert.areEqual("System,Light,Dark", snapshot.definitions.find(t => t.name.text === "desktop.mode")?.type.options.map(t => t.value).join(","));
      Assert.areEqual("Automatic Automatically,AtStart Only at start,OnRequest Only when I ask",
        snapshot.definitions.find(t => t.name.text === "desktop.updateChecks")?.type.options.map(t => `${t.value} ${t.title}`).join(","));
    });
  }

  @TestMethod
  public saysThatModulesFollowTheUpdateChoiceOnceAModuleLooksForNewerTools(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const modules = [new ModuleSourceFixture("notes", ShellSettingsTests.PART), new ModuleSourceFixture("agents", ShellSettingsTests.PART)];
      await fixture.startAsync(30_000, await fixture.writeModulesAsync(modules, [], [], ["agents"]));

      Assert.areEqual(
        `${ShellSettingsTests.UPDATES} Modules that look for newer versions of the tools they use follow the same choice: with Only when I ask, they wait for you to ask too. ` +
          "Until the app has read this device's choice at start, they wait for it before they look.",
        await ShellSettingsTests.describeUpdateChecksAsync(fixture));
    });
  }

  @TestMethod
  public saysNothingAboutModulesInTheUpdateChoiceWhileNoneLooksForNewerTools(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("notes", ShellSettingsTests.PART)]));

      Assert.areEqual(ShellSettingsTests.UPDATES, await ShellSettingsTests.describeUpdateChecksAsync(fixture));
    });
  }

  @TestMethod
  public keepsATextSizeSetToTheOldDefaultWhileAnUnsetOneTakesTheNewDefault(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await fixture.startAsync(30_000, await fixture.writeModulesAsync([]));
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const size = (name: string, device: string = "d1"): SettingKey => new SettingKey(QualifiedName.parse(name), null, device);

      connection.sendMessages(
        new Request("main:1", ShellMethods.setSetting, new SettingValue(size("desktop.messageSize"), 14).toJson()),
        new Request("main:2", ShellMethods.readSetting, size("desktop.messageSize").toJson()),
        new Request("main:3", ShellMethods.readSetting, size("desktop.codeSize").toJson()),
        new Request("main:4", ShellMethods.readSetting, size("desktop.panelSize").toJson()),
        new Request("main:5", ShellMethods.setSetting, new SettingValue(size("desktop.codeSize", "d2"), 13).toJson()),
        new Request("main:6", ShellMethods.readSetting, size("desktop.codeSize", "d2").toJson()));
      const { responses } = await RuntimeHostFixture.readMessagesAsync(connection, 8);

      Assert.areEqual(JSON.stringify([
        { name: "desktop.messageSize", value: 14, isSet: true },
        { name: "desktop.codeSize", value: 12, isSet: false },
        { name: "desktop.panelSize", value: 13, isSet: false },
        { name: "desktop.codeSize", value: 13, isSet: true }
      ]), JSON.stringify(["main:2", "main:3", "main:4", "main:6"].map(t => responses.get(t)?.payload)));
    });
  }

  @TestMethod
  public namesWhereEachPlatformShowsTheTrayIconAndTurnsItOnByDefaultExceptOnMacOS(): void {
    const product = ProductInfo.current.name;

    const trays = ["win32", "darwin", "linux"].map(t => ShellSettings.definitionsFor(t).find(u => u.name.text === ShellSettings.trayIcon.text));

    Assert.areEqual(
      [`Show ${product} in the notification area true`, `Show ${product} in the menu bar false`, `Show ${product} in the tray true`].join(),
      trays.map(t => `${t?.title} ${String(t?.defaultValue)}`).join());
    Assert.areEqual("Boolean Device Notifications Background", [trays[0]?.type.kind, trays[0]?.locality, trays[0]?.page, trays[0]?.group].join(" "));
    Assert.areEqual(
      `An icon that shows when work is running or notifications are unread, with a menu to open ${product}, turn on Do not disturb or quit.`,
      trays[2]?.description);
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async turnsTheTrayIconOnOrOffByDefaultAsTheAppSaysOnEveryPlatform(isOn: boolean): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "product.json");
    await writeFile(file, JSON.stringify({ ...JsonReader.parse(await readFile(ProductInfo.file, "utf8")).toJson(), settingDefaults: { "desktop.trayIcon": isOn } }));
    const info = ProductInfo.read(file);

    for (const platform of ["win32", "darwin", "linux"]) {
      Assert.areEqual(isOn, ShellSettings.isTrayIconOnByDefault(platform, info));
      Assert.areEqual(isOn, ShellSettings.definitionsFor(platform, info).find(t => t.name.text === ShellSettings.trayIcon.text)?.defaultValue);
    }
  }

  @TestMethod
  public offersHidingFromTheDockOnlyOnMacOSOffByDefaultBelowTheTrayIcon(): void {
    const product = ProductInfo.current.name;

    const names = (platform: string): readonly string[] => ShellSettings.definitionsFor(platform).map(t => t.name.text);
    const mac = names("darwin");
    const hide = ShellSettings.definitionsFor("darwin").find(t => t.name.text === "desktop.hideDockWithoutWindows");

    Assert.isFalse(names("win32").includes("desktop.hideDockWithoutWindows"));
    Assert.isFalse(names("linux").includes("desktop.hideDockWithoutWindows"));
    Assert.areEqual(mac.indexOf("desktop.trayIcon") + 1, mac.indexOf("desktop.hideDockWithoutWindows"));
    Assert.areEqual(ShellSettings.hideDock.text, hide?.name.text);
    Assert.areEqual("Hide from the Dock while no window is open false Boolean Device Notifications Background",
      [hide?.title, String(hide?.defaultValue), hide?.type.kind, hide?.locality, hide?.page, hide?.group].join(" "));
    Assert.areEqual(`Takes ${product} out of the Dock and the app switcher once its last window closes, while its menu bar icon shows; opening a window brings it back.`,
      hide?.description);
  }

  @TestMethod
  @TestData("null")
  @TestData("[]")
  @TestData("[\"desktop.codeSize\",\"desktop.trayIcon\"]")
  @TestData("[\"desktop.spellCheckLanguages\"]")
  public async showsTheBaseAndTheSettingsTheAppNamesAndFixesTheOthersAtTheirDefaultsOverWhatThePersonChose(text: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "product.json");
    const shown: readonly string[] | null = JSON.parse(text);
    const lists = { settingDefaults: { "desktop.trayIcon": false }, windowOpacity: true, ...Object.isNull(shown) ? {} : { shownSettings: shown } };
    await writeFile(file, JSON.stringify({ ...JsonReader.parse(await readFile(ProductInfo.file, "utf8")).toJson(), ...lists }));
    const info = ProductInfo.read(file);
    const chosen: readonly (readonly [QualifiedName, JsonValue])[] = [[ShellSettings.previewTabs, false], [ShellSettings.codeSize, 16], [ShellSettings.trayIcon, true], [ShellSettings.mode, "Dark"]];

    for (const platform of ["win32", "darwin", "linux"]) {
      const definitions = ShellSettings.definitionsFor(platform, info);
      const names = definitions.map(t => t.name.text);
      const hidden = info.hiddenSettings(definitions, platform).map(t => t.text);
      const fixed = definitions.map(t => t.name).filter(t => info.isFixed(t));
      await using settings = await SettingsFixture.createAsync(definitions);
      for (const [name, value] of chosen)
        await settings.service.write(new SettingValue(new SettingKey(name, null, "d1"), value));
      const service = new SettingsService(settings.database, definitions, settings.diagnostics, [], fixed);

      const choosable = names.filter(t => !ShellSettingsTests.BASE.includes(t));
      const isShown = (name: string): boolean => (Object.isNull(shown) || shown.includes(name)) && (name !== "desktop.menuBar" || platform !== "darwin");
      Assert.areEqual(choosable.filter(t => !isShown(t)).join(), hidden.join());
      Assert.areEqual(Object.isNull(shown) ? String.empty : choosable.filter(t => !shown.includes(t)).join(), fixed.map(t => t.text).join());
      Assert.areEqual(
        [!Object.isNull(shown), isShown("desktop.codeSize") ? 16 : 12, isShown("desktop.trayIcon"), "Dark"].join(),
        chosen.map(([name]) => service.read(new SettingKey(name, null, "d1"))).join());
    }
  }

  @TestMethod
  public async showsTheSpellingLanguagesWhileCheckSpellingIsOnAndAlwaysInAnAppThatShowsThemAlone(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "product.json");
    const read = async (lists: Readonly<Record<string, unknown>>): Promise<string> => {
      await writeFile(file, JSON.stringify({ ...JsonReader.parse(await readFile(ProductInfo.file, "utf8")).toJson(), ...lists }));
      return JSON.stringify(ShellSettings.definitionsFor("linux", ProductInfo.read(file)).find(t => t.name.text === ShellSettings.spellCheckLanguages.text)?.shownWhile?.toJson() ?? null);
    };
    const match = JSON.stringify({ setting: "desktop.spellCheck", value: true });

    Assert.areEqual([match, match, "null"].join("|"),
      [await read({}), await read({ shownSettings: ["desktop.spellCheck", "desktop.spellCheckLanguages"] }), await read({ shownSettings: ["desktop.spellCheckLanguages"] })].join("|"));
  }

  @TestMethod
  public async hidesTheSettingsTheAppDoesNotNameAndKeepsTheirDefaultsThroughTheRuntime(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "product.json");
    await writeFile(file, JSON.stringify({ ...JsonReader.parse(await readFile(ProductInfo.file, "utf8")).toJson(), shownSettings: ["desktop.codeSize"] }));
    const info = ProductInfo.read(file);
    const current = mock.getter(ProductInfo, "current", () => info);
    try {
      await RuntimeHostFixture.runAsync(async fixture => {
        await fixture.startAsync(30_000, await fixture.writeModulesAsync([]));
        const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

        await RuntimeHostFixture.callAsync(connection, "main:1", ShellMethods.setSetting, new SettingValue(new SettingKey(ShellSettings.previewTabs), false).toJson());
        const read = await RuntimeHostFixture.callAsync(connection, "main:2", ShellMethods.readSetting, new SettingKey(ShellSettings.previewTabs).toJson());
        const snapshot = SettingsSnapshot.fromJson((await RuntimeHostFixture.callAsync(connection, "main:3", ShellMethods.settings, new SettingsQuery("d1").toJson())).payload);

        const hidden = snapshot.hidden.map(t => t.text);
        Assert.areEqual(JSON.stringify({ name: "desktop.previewTabs", value: true, isSet: false }), JSON.stringify(read.payload));
        Assert.areEqual(snapshot.definitions.map(t => t.name.text).filter(t => t !== "desktop.codeSize" && !ShellSettingsTests.BASE.includes(t)).join(), hidden.join());
      });
    }
    finally {
      current.mock.restore();
    }
  }

  private static async describeUpdateChecksAsync(fixture: RuntimeHostFixture): Promise<string | undefined> {
    const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
    const snapshot = SettingsSnapshot.fromJson((await RuntimeHostFixture.callAsync(connection, "main:1", ShellMethods.settings, new SettingsQuery("d1").toJson())).payload);
    return snapshot.definitions.find(t => t.name.text === ShellSettings.updateChecks.text)?.description;
  }
}
