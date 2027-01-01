/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { EngineSelection } from "../../../src/services/desktop/engine-selection.js";
import { NamedEngineFixture } from "../../fixtures/named-engine.fixture.js";
import { SourceTreeFixture } from "../../fixtures/source-tree.fixture.js";

@TestClass
export class EngineSelectionTests {
  @TestMethod
  public async takesElectronsPackageWithoutAnEntryAsync(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync({ "node_modules/electron/package.json": "{\"version\":\"44.9.1\"}" });

    const bare = await EngineSelection.readAsync(tree.path, "linux", "x64");
    await tree.writeAsync({ "package.json": "{\"desktop\":{}}" });
    const selection = await EngineSelection.readAsync(tree.path, "linux", "x64");

    Assert.isNull(bare.named);
    Assert.isNull(selection.named);
    Assert.areEqual(path.join(tree.path, "node_modules", "electron", "dist"), selection.distribution);
    Assert.areEqual("44.9.1", await selection.readVersionAsync());
    Assert.areEqual(String.empty, selection.record);
  }

  @TestMethod
  public async givesEachNamedElectronAFolderOfItsOwnAsync(): Promise<void> {
    await using engine = await NamedEngineFixture.createAsync();
    const first = await engine.selectAsync();
    await engine.nameAsync({ version: NamedEngineFixture.VERSION, url: NamedEngineFixture.URL, checksums: { "linux-x64": "a".repeat(64) } });
    const second = await engine.selectAsync();

    Assert.areEqual(path.join(engine.engines, `44.9.1+sample-linux-x64-${engine.checksum.slice(0, 16)}`, "dist"), first.distribution);
    Assert.areEqual(path.join(engine.engines, `44.9.1+sample-linux-x64-${"a".repeat(16)}`), second.location);
    Assert.areEqual("44.9.1+sample", await first.readVersionAsync());
    Assert.areNotEqual(first.record, second.record);
  }

  @TestMethod
  public async refusesAnotherMajorVersionAnEntryOfAnotherKindAndATargetWithoutAChecksumAsync(): Promise<void> {
    await using engine = await NamedEngineFixture.createAsync();
    const other = await Assert.throwsAsync(() => EngineSelection.readAsync(engine.path, "linux", "arm64"), BuildException);
    await engine.nameAsync({ version: "45.0.0", url: NamedEngineFixture.URL, checksums: { "linux-x64": engine.checksum } });
    const major = await Assert.throwsAsync(() => engine.selectAsync(), BuildException);
    await engine.nameAsync("45.0.0");
    const kind = await Assert.throwsAsync(() => engine.selectAsync(), BuildException);

    Assert.areEqual("desktop.electron has no checksum for linux-arm64, only for linux-x64, so the app can't be built for it.", other.message);
    Assert.areEqual("desktop.electron names Electron 45.0.0, but Noldova Desktop needs the major version of Electron 44.9.1.", major.message);
    Assert.areEqual("The root package.json's desktop.electron must be an object with a version, a url and checksums.", kind.message);
  }

  @TestMethod
  public async refusesAnElectronPackageWithoutAVersionAsync(): Promise<void> {
    await using tree = await SourceTreeFixture.createAsync({ "node_modules/electron/package.json": "{}" });

    const error = await Assert.throwsAsync(async () => (await EngineSelection.readAsync(tree.path, "linux", "x64")).readVersionAsync(), BuildException);

    Assert.areEqual(`${path.join(tree.path, "node_modules", "electron", "package.json")} has no version for Electron.`, error.message);
  }

  @TestMethod
  public async callsOnlyAFolderWithItsRecordInstalledAsync(): Promise<void> {
    await using engine = await NamedEngineFixture.createAsync();
    const selection = await engine.selectAsync();
    const relative = path.relative(engine.path, selection.location).split(path.sep).join("/");

    Assert.isFalse(await selection.isNamedInstalledAsync());
    await engine.makeFolderAsync(selection.location);
    Assert.isFalse(await selection.isNamedInstalledAsync());
    await engine.writeAsync({ [`${relative}/dist/electron`]: "another" });
    const bare = await Assert.throwsAsync(() => selection.isNamedInstalledAsync(), BuildException);
    await engine.writeAsync({ [`${relative}/electron.json`]: "{}" });
    await Assert.throwsAsync(() => selection.isNamedInstalledAsync(), BuildException);
    await engine.writeAsync({ [`${relative}/electron.json`]: selection.record });
    Assert.isTrue(await selection.isNamedInstalledAsync());
    await engine.removeAsync(path.join(selection.distribution, "electron"));
    const incomplete = await Assert.throwsAsync(() => selection.isNamedInstalledAsync(), BuildException);
    await engine.removeAsync(selection.distribution);
    const gone = await Assert.throwsAsync(() => selection.isNamedInstalledAsync(), BuildException);

    Assert.areEqual(`${selection.location} holds the record of the Electron that desktop.electron names, but not its program ${path.join(selection.distribution, "electron")}. Move the folder away, then build again.`, incomplete.message);
    Assert.areEqual(incomplete.message, gone.message);
    Assert.areEqual(`${selection.location} doesn't hold the record of the Electron that desktop.electron names. Move the folder away, then build again.`, bare.message);
  }

  @TestMethod
  public async tellsAFolderItCannotReadAsync(): Promise<void> {
    await using engine = await NamedEngineFixture.createAsync();
    const selection = await engine.selectAsync();
    Object.defineProperty(selection, "location", { value: "a\0b" });

    await Assert.throwsAsync(() => selection.isNamedInstalledAsync(), TypeError);
  }
}
