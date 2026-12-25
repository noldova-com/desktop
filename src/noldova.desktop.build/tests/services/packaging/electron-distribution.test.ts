/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { FolderCreation } from "../../../src/services/files/folder-creation.js";
import { BuildException } from "../../../src/exceptions/build.exception.js";
import { ElectronDistribution } from "../../../src/services/packaging/electron-distribution.js";
import { FolderFixture } from "../../fixtures/folder.fixture.js";

@TestClass
export class ElectronDistributionTests {
  @TestMethod
  public async readsElectronsVersionFromItsManifest(): Promise<void> {
    await using folder = await ElectronDistributionTests.createFolderAsync();
    await ElectronDistributionTests.writeAsync(folder.path, "node_modules/electron/package.json", JSON.stringify({ name: "electron", version: "44.9.1" }));

    const version = await new ElectronDistribution(folder.path, path.join(folder.path, "copy")).readVersionAsync();

    Assert.areEqual("44.9.1", version);
  }

  @TestMethod
  public async refusesAManifestWithoutAVersion(): Promise<void> {
    await using folder = await ElectronDistributionTests.createFolderAsync();
    await ElectronDistributionTests.writeAsync(folder.path, "node_modules/electron/package.json", JSON.stringify({ name: "electron" }));
    const manifest = path.join(folder.path, "node_modules", "electron", "package.json");

    const error = await Assert.throwsAsync(() => new ElectronDistribution(folder.path, path.join(folder.path, "copy")).readVersionAsync(), BuildException);

    Assert.areEqual(`${manifest} has no version for Electron.`, error.message);
    Assert.isDefined(error.cause);
  }

  @TestMethod
  public async copiesTheDistributionWithoutItsVersionFileAndDefaultAppOverAnEarlierCopy(): Promise<void> {
    await using folder = await ElectronDistributionTests.createFolderAsync();
    await ElectronDistributionTests.writeAsync(folder.path, "node_modules/electron/dist/electron", "binary");
    await ElectronDistributionTests.writeAsync(folder.path, "node_modules/electron/dist/version", "44.9.1");
    await ElectronDistributionTests.writeAsync(folder.path, "node_modules/electron/dist/resources/default_app.asar", "default");
    await ElectronDistributionTests.writeAsync(folder.path, "node_modules/electron/dist/resources/locale.pak", "locale");
    await ElectronDistributionTests.writeAsync(folder.path, "copy/stale", "stale");
    await ElectronDistributionTests.writeLicensesAsync(folder.path);
    const distribution = new ElectronDistribution(folder.path, path.join(folder.path, "copy"));

    await distribution.copyAsync();

    Assert.areEqual("binary", await readFile(path.join(distribution.folder, "electron"), "utf8"));
    Assert.areEqual("locale", await readFile(path.join(distribution.folder, "resources", "locale.pak"), "utf8"));
    Assert.isFalse(existsSync(path.join(distribution.folder, "version")));
    Assert.isFalse(existsSync(path.join(distribution.folder, "resources", "default_app.asar")));
    Assert.isFalse(existsSync(path.join(distribution.folder, "stale")));
  }

  @TestMethod
  public async takesElectronsOwnCameraAndMicrophoneReasonsOutOfTheCopy(): Promise<void> {
    await using folder = await ElectronDistributionTests.createFolderAsync();
    const plist = "node_modules/electron/dist/Electron.app/Contents/Info.plist";
    const format = (reasons: string): string => `<plist version="1.0">\n  <dict>\n    <key>CFBundleName</key>\n    <string>Electron</string>\n${reasons}    <key>LSMinimumSystemVersion</key>\n    <string>12.0</string>\n  </dict>\n</plist>\n`;
    const text = format("    <key>NSMicrophoneUsageDescription</key>\n    <string>This app needs access to the microphone</string>\n    <key>NSCameraUsageDescription</key>\n    <string>This app needs access to the camera</string>\n");
    await ElectronDistributionTests.writeAsync(folder.path, plist, text);
    await ElectronDistributionTests.writeLicensesAsync(folder.path);
    const distribution = new ElectronDistribution(folder.path, path.join(folder.path, "copy"));
    const copy = path.join(distribution.folder, "Electron.app", "Contents", "Info.plist");

    await distribution.copyAsync();

    Assert.areEqual(format(""), await readFile(copy, "utf8"));
    Assert.areEqual(text, await readFile(path.join(folder.path, ...plist.split("/")), "utf8"));

    await ElectronDistributionTests.writeAsync(folder.path, plist, "bplist00 NSCameraUsageDescription");
    const error = await Assert.throwsAsync(() => distribution.copyAsync(), BuildException);

    Assert.areEqual(`${copy} still names Electron's own reasons for the camera or the microphone, so the package cannot be built.`, error.message);
  }

  @TestMethod
  public async refusesADistributionWithoutALicenseOrWithAnEmptyOneAndKeepsTheEarlierCopy(): Promise<void> {
    await using folder = await ElectronDistributionTests.createFolderAsync();
    const distribution = new ElectronDistribution(folder.path, path.join(folder.path, "copy"));
    await ElectronDistributionTests.writeAsync(folder.path, "copy/earlier", "earlier");

    for (const name of ["LICENSE", "LICENSES.chromium.html"]) {
      await ElectronDistributionTests.writeLicensesAsync(folder.path);
      const file = path.join(folder.path, "node_modules", "electron", "dist", name);
      for (const spoilAsync of [() => writeFile(file, String.empty), () => rm(file)]) {
        await spoilAsync();

        const error = await Assert.throwsAsync(() => distribution.copyAsync(), BuildException);

        Assert.areEqual(`${file} is missing or empty, so the package would ship without a license text of Electron or Chromium.`, error.message);
        Assert.isTrue(existsSync(path.join(distribution.folder, "earlier")));
      }
    }
  }

  private static async writeLicensesAsync(folder: string): Promise<void> {
    for (const name of ["LICENSE", "LICENSES.chromium.html"])
      await ElectronDistributionTests.writeAsync(folder, `node_modules/electron/dist/${name}`, "license");
  }

  private static async writeAsync(folder: string, file: string, text: string): Promise<void> {
    const target = path.join(folder, ...file.split("/"));
    await FolderFixture.ensureAsync(path.dirname(target));
    await writeFile(target, text);
  }

  private static async createFolderAsync(): Promise<{ path: string } & AsyncDisposable> {
    const folder = await FolderCreation.createTemporaryAsync("electron-distribution-");
    return { path: folder, [Symbol.asyncDispose]: () => rm(folder, { recursive: true, force: true }) };
  }
}
