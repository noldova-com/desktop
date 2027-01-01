/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { RootManifest } from "../../../src/models/packages/root-manifest.js";
import { Resources } from "../../../src/resources.js";
import { SourceTreeFixture } from "../../fixtures/source-tree.fixture.js";

@TestClass
export class RootManifestTests {
  private static readonly DEFAULT_PREFIX: string = "@noldova/desktop.";

  @TestMethod
  public async takesTheDefaultPrefixWhenTheRootHasNoManifestAsync(): Promise<void> {
    await using folder = await RootManifestTests.createFolderAsync();

    Assert.areEqual(RootManifestTests.DEFAULT_PREFIX, await RootManifest.readModulePackagePrefixAsync(folder.path));
  }

  @TestMethod
  @TestData("not JSON")
  @TestData("1")
  @TestData("null")
  @TestData("{}")
  @TestData("{\"desktop\":1}")
  @TestData("{\"desktop\":null}")
  @TestData("{\"desktop\":{}}")
  public async takesTheDefaultPrefixWhenTheManifestNamesNoneAsync(text: string): Promise<void> {
    await using folder = await RootManifestTests.createFolderAsync(text);

    Assert.areEqual(RootManifestTests.DEFAULT_PREFIX, await RootManifest.readModulePackagePrefixAsync(folder.path));
  }

  @TestMethod
  @TestData("@example/")
  @TestData("@example/app.")
  @TestData("@noldova-com/desktop-")
  public async readsTheAppsPrefixAsync(prefix: string): Promise<void> {
    await using folder = await RootManifestTests.createFolderAsync(JSON.stringify({ desktop: { modulePackagePrefix: prefix } }));

    Assert.areEqual(prefix, await RootManifest.readModulePackagePrefixAsync(folder.path));
  }

  @TestMethod
  @TestData("1")
  @TestData("\"example\"")
  @TestData("\"@example\"")
  @TestData("\"@example/app\"")
  public async refusesAPrefixOfAnyOtherFormAsync(value: string): Promise<void> {
    await using folder = await RootManifestTests.createFolderAsync(`{"desktop":{"modulePackagePrefix":${value}}}`);

    await Assert.throwsAsync(() => RootManifest.readModulePackagePrefixAsync(folder.path), BuildException);
  }

  @TestMethod
  public async passesOnAFailureToReadTheManifestOtherThanAMissingFileAsync(): Promise<void> {
    await using folder = await RootManifestTests.createFolderAsync();
    await mkdir(path.join(folder.path, "package.json"));

    const error = await Assert.throwsAsync(() => RootManifest.readModulePackagePrefixAsync(folder.path), Error);
    const engineError = await Assert.throwsAsync(() => RootManifest.readNamedEngineAsync(folder.path), Error);

    Assert.isFalse(error instanceof BuildException);
    Assert.isFalse(engineError instanceof BuildException);
  }

  @TestMethod
  public async readsTheVersionTheProtocolVersionAndTheOverridesAsync(): Promise<void> {
    await using folder = await RootManifestTests.createFolderAsync(JSON.stringify({ version: "1.2.3-rc.1", desktop: { protocolVersion: 4 }, overrides: { "shared-type": "2.1.0" } }));

    const manifest = await RootManifest.readAsync(folder.path);

    Assert.areEqual("1.2.3-rc.1", manifest.productVersion);
    Assert.areEqual(4, manifest.protocolVersion);
    Assert.areEqual(JSON.stringify({ "shared-type": "2.1.0" }), JSON.stringify(manifest.overrides));
  }

  @TestMethod
  public async refusesARootWithoutAManifestAsync(): Promise<void> {
    await using folder = await RootManifestTests.createFolderAsync();

    const error = await Assert.throwsAsync(() => RootManifest.readAsync(folder.path), BuildException);

    Assert.areEqual(Resources.rootVersionInvalid, error.message);
    Assert.isInstanceOf(error.cause, Error);
  }

  @TestMethod
  public async readsTheAppsSettingDefaultsByNameAsync(): Promise<void> {
    await using folder = await RootManifestTests.createFolderAsync(JSON.stringify({ desktop: { settingDefaults: { "clock.restoreAtStart": false, "notes.width": 40, "notes.title": "" } } }));

    const defaults = await RootManifest.readSettingDefaultsAsync(folder.path);

    Assert.areEqual(JSON.stringify([["clock.restoreAtStart", false], ["notes.width", 40], ["notes.title", ""]]), JSON.stringify([...defaults]));
  }

  @TestMethod
  @TestData("{}")
  @TestData("{\"desktop\":1}")
  @TestData("{\"desktop\":{}}")
  @TestData("{\"desktop\":{\"settingDefaults\":{}}}")
  public async readsNoSettingDefaultsWhereTheAppGivesNoneAsync(manifest: string): Promise<void> {
    await using folder = await RootManifestTests.createFolderAsync(manifest);

    Assert.areEqual(0, (await RootManifest.readSettingDefaultsAsync(folder.path)).size);
  }

  @TestMethod
  @TestData("[]")
  @TestData("null")
  @TestData("1")
  @TestData("\"clock.restoreAtStart\"")
  public async refusesSettingDefaultsThatAreNotAnObjectAsync(value: string): Promise<void> {
    await using folder = await RootManifestTests.createFolderAsync(`{"desktop":{"settingDefaults":${value}}}`);

    const error = await Assert.throwsAsync(() => RootManifest.readSettingDefaultsAsync(folder.path), BuildException);

    Assert.areEqual(Resources.rootSettingDefaultsInvalid, error.message);
    Assert.areEqual("The root package.json's desktop.settingDefaults must be an object that maps a module's setting name, or desktop.trayIcon, to its default in this app.", error.message);
  }

  @TestMethod
  public async refusesTheAppsSettingListsWhenTheManifestCannotBeReadAsync(): Promise<void> {
    await using folder = await RootManifestTests.createFolderAsync("{");

    const defaults = await Assert.throwsAsync(() => RootManifest.readSettingDefaultsAsync(folder.path), BuildException);
    const fixed = await Assert.throwsAsync(() => RootManifest.readFixedSettingsAsync(folder.path), BuildException);
    const shown = await Assert.throwsAsync(() => RootManifest.readShownSettingsAsync(folder.path), BuildException);

    Assert.areEqual(Resources.rootSettingDefaultsInvalid, defaults.message);
    Assert.areEqual("The root package.json's desktop.fixedSettings must be an object that maps a module's setting name to its value in this app.", fixed.message);
    Assert.areEqual("The root package.json's desktop.shownSettings must be a list of the names of Noldova Desktop's settings the app shows, each once.", shown.message);
  }

  @TestMethod
  public async readsTheValuesAnAppFixesAndTheSettingsItShowsAsync(): Promise<void> {
    await using naming = await RootManifestTests.createFolderAsync(JSON.stringify({ desktop: { fixedSettings: { "clock.keep": true }, shownSettings: ["desktop.codeSize", "desktop.spellCheck"] } }));
    await using empty = await RootManifestTests.createFolderAsync(JSON.stringify({ desktop: { shownSettings: [] } }));
    await using none = await RootManifestTests.createFolderAsync("{}");

    const read = await Promise.all([naming, empty, none].map(async t =>
      [[...await RootManifest.readFixedSettingsAsync(t.path)], await RootManifest.readShownSettingsAsync(t.path)]));

    Assert.areEqual(JSON.stringify([[[["clock.keep", true]], ["desktop.codeSize", "desktop.spellCheck"]], [[], []], [[], null]]), JSON.stringify(read));
  }

  @TestMethod
  @TestData("{\"desktop.codeSize\":true}")
  @TestData("null")
  @TestData("[1]")
  @TestData("[\"desktop.codeSize\",\"desktop.codeSize\"]")
  public async refusesShownSettingsThatAreNotAListOfDistinctNamesAsync(value: string): Promise<void> {
    await using folder = await RootManifestTests.createFolderAsync(`{"desktop":{"shownSettings":${value}}}`);

    const error = await Assert.throwsAsync(() => RootManifest.readShownSettingsAsync(folder.path), BuildException);

    Assert.areEqual(Resources.rootShownSettingsInvalid, error.message);
  }

  @TestMethod
  @TestData("desktop.fontSize")
  @TestData("desktop.mode")
  @TestData("desktop.windowOpacity")
  @TestData("notes.width")
  public async refusesAShownSettingAnAppDoesNotChooseAndListsTheOnesItDoesAsync(name: string): Promise<void> {
    await using folder = await RootManifestTests.createFolderAsync(JSON.stringify({ desktop: { shownSettings: ["desktop.codeSize", name] } }));

    const error = await Assert.throwsAsync(() => RootManifest.readShownSettingsAsync(folder.path), BuildException);

    Assert.areEqual(`The root package.json's desktop.shownSettings names ${name}, which isn't a setting of Noldova Desktop that an app chooses. It can name desktop.messageSize, desktop.codeSize, `
      + "desktop.tabsSide, desktop.leftDockStyle, desktop.rightDockStyle, desktop.menuBar, desktop.viewPanels, desktop.previewTabs, desktop.recentCommandCount, desktop.spellCheck, "
      + "desktop.spellCheckLanguages, desktop.mutedModules, desktop.trayIcon, desktop.hideDockWithoutWindows, desktop.keepTerminalsOnQuit; every app shows Noldova Desktop's other settings.", error.message);
  }

  @TestMethod
  public readsTheAppsOverridesAsTheyAre(): void {
    const manifest = { version: "1.2.3" };

    const read = [{ "shared-type": "2.1.0" }, [], null].map(t => RootManifest.parse(JSON.stringify({ ...manifest, overrides: t })).overrides);

    Assert.areEqual(JSON.stringify([{ "shared-type": "2.1.0" }, [], null]), JSON.stringify(read));
    Assert.isUndefined(RootManifest.parse(JSON.stringify(manifest)).overrides);
  }

  @TestMethod
  public readsNoProtocolVersionWithoutADesktopObjectOrTheField(): void {
    for (const desktop of [undefined, [], 1, {}])
      Assert.isNull(RootManifest.parse(JSON.stringify({ version: "1.0.0", desktop })).protocolVersion);
  }

  @TestMethod
  public refusesAManifestThatIsNotJsonOrHasNoVersionOfTheForm(): void {
    for (const text of ["{", JSON.stringify({}), JSON.stringify({ version: 1 }), JSON.stringify({ version: "1.0" }), JSON.stringify({ version: "1.0.0-01" })])
      Assert.areEqual(Resources.rootVersionInvalid, Assert.throws(() => RootManifest.parse(text), BuildException).message);
  }

  @TestMethod
  public refusesAProtocolVersionThatIsNotAPositiveWholeNumber(): void {
    for (const protocolVersion of ["4", 0, 1.5, -1])
      Assert.areEqual(Resources.rootProtocolVersionInvalid,
        Assert.throws(() => RootManifest.parse(JSON.stringify({ version: "1.0.0", desktop: { protocolVersion } })), BuildException).message);
  }

  private static createFolderAsync(manifest?: string): Promise<SourceTreeFixture> {
    return SourceTreeFixture.createAsync(Object.isUndefined(manifest) ? {} : { "package.json": manifest });
  }
}
