/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { readFile, readlink, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { PassThrough } from "node:stream";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { FolderCreation } from "../../../src/services/files/folder-creation.js";
import { BuildException } from "../../../src/exceptions/build.exception.js";
import { ProcessResult } from "../../../src/models/processes/process-result.js";
import { DevelopmentBinary } from "../../../src/services/desktop/development-binary.js";
import { EngineSelection } from "../../../src/services/desktop/engine-selection.js";
import { BrieflyHeldFileFixture } from "../../fixtures/briefly-held-file.fixture.js";
import { DevelopmentFolderFixture } from "../../fixtures/development-folder.fixture.js";
import { HeldFileFixture } from "../../fixtures/held-file.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { ProgramRunFixture } from "../../fixtures/program-run.fixture.js";
import { ScriptedRunnerFixture } from "../../fixtures/scripted-runner.fixture.js";

@TestClass
export class DevelopmentBinaryTests {
  private static readonly PREPARING: string = "Preparing the Sample App development binary...\n";

  @TestMethod
  public async preparesTheLinuxBinaryOnlyWhenItsInputsChangeOrItIsGoneAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeLinuxDistributionAsync();
    const binary = new DevelopmentBinary(folder.path, new ScriptedRunnerFixture(), "linux", "x64");

    const first = await DevelopmentBinaryTests.prepareAsync(binary);
    const unchanged = await DevelopmentBinaryTests.prepareAsync(binary);
    await writeFile(path.join(folder.output, "development-app.sha256"), "stale");
    const stale = await DevelopmentBinaryTests.prepareAsync(binary);
    await rm(path.join(folder.output, "sample-app"));
    const removed = await DevelopmentBinaryTests.prepareAsync(binary);

    const expected = path.join(folder.output, "sample-app");
    Assert.areEqual(`${expected} ${DevelopmentBinaryTests.PREPARING}`, first);
    Assert.areEqual(`${expected} `, unchanged);
    Assert.areEqual(first, stale);
    Assert.areEqual(first, removed);
    Assert.areEqual(expected, await readFile(path.join(folder.output, "path.txt"), "utf8"));
    Assert.areEqual(folder.output, binary.output);
  }

  @TestMethod
  public async preparesAnotherBinaryWheneverTheAppNamesAnotherElectronAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeLinuxDistributionAsync();
    const binary = new DevelopmentBinary(folder.path, new ScriptedRunnerFixture(), "linux", "x64");
    const nameAsync = async (checksum: string | null): Promise<void> => {
      const electron = Object.isNull(checksum) ? {} : { electron: { version: "44.9.1+sample", url: "https://example.com/{version}/{target}.zip", checksums: { "linux-x64": checksum } } };
      await folder.writeAsync(["package.json"], JSON.stringify({
        name: "sample-app", version: "1.2.3", desktop: { protocolVersion: 1, modules: [], product: DevelopmentFolderFixture.PRODUCT, ...electron }
      }));
      if (Object.isNull(checksum))
        return;
      const selection = await EngineSelection.readAsync(folder.path, "linux", "x64");
      const segments = path.relative(folder.path, selection.location).split(path.sep);
      await folder.writeAsync([...segments, "dist", "electron"], checksum);
      await folder.writeAsync([...segments, "electron.json"], selection.record);
    };
    const seen: string[] = [];
    for (const checksum of [null, "a".repeat(64), "b".repeat(64), null]) {
      await nameAsync(checksum);
      const before = await binary.findPreparedAsync();
      await DevelopmentBinaryTests.prepareAsync(binary);
      seen.push(`${String(Object.isNull(before))} ${(await readFile(path.join(folder.output, "sample-app"), "utf8")).slice(0, 8)}`);
      Assert.isFalse(Object.isNull(await binary.findPreparedAsync()));
    }

    Assert.areEqual("true electron|true aaaaaaaa|true bbbbbbbb|true electron", seen.join("|"));
  }

  @TestMethod
  public async writesTheIconsAPackageNamesBeforeItLooksForTheBinaryAndBeforeItPreparesItAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeLinuxDistributionAsync();
    await folder.writeAsync(["package.json"], JSON.stringify({
      name: "sample-app", version: "1.2.3", desktop: { protocolVersion: 1, modules: [], product: { ...DevelopmentFolderFixture.PRODUCT, icons: { package: "sample-brand", app: "sample" } } }
    }));
    const dock = await readFile(path.join(process.cwd(), "assets", "icons", "icon-dock-512.png"));
    await folder.writeAsync(["node_modules", "sample-brand", "package.json"], JSON.stringify({ name: "sample-brand", exports: { "./icons/*": "./icons/*" } }));
    await folder.writeAsync(["node_modules", "sample-brand", "icons", "sample.ico"], await readFile(path.join(process.cwd(), "assets", "icons", "icon-dark.ico")));
    for (const [file, content] of [["sample-512.png", "512"], ["sample-128.png", "128"], ["sample-dock-512.png", dock]] as const)
      await folder.writeAsync(["node_modules", "sample-brand", "icons", file], content);
    for (const state of ["idle", "unread", "running", "both"])
      for (const suffix of [".ico", ".png", "@2x.png", "Template.png", "Template@2x.png"])
        await folder.writeAsync(["node_modules", "sample-brand", "icons", "tray", "sample", `tray-${state}${suffix}`], suffix);
    const binary = new DevelopmentBinary(folder.path, new ScriptedRunnerFixture(), "linux", "x64");
    const icon = path.join(folder.path, "_build", "icons", "icon-dock-512.png");

    const found = await binary.findPreparedAsync();
    const writtenToLook = existsSync(icon);
    await rm(path.join(folder.path, "_build", "icons"), { recursive: true, force: true });
    const prepared = await DevelopmentBinaryTests.prepareAsync(binary);

    Assert.isNull(found);
    Assert.isTrue(writtenToLook);
    Assert.areEqual(`${path.join(folder.output, "sample-app")} ${DevelopmentBinaryTests.PREPARING}`, prepared);
    Assert.isTrue(dock.equals(await readFile(icon)));
  }

  @TestMethod
  public async writesThePackageThatStartsTheMainScriptWithTheProductsNameAndVersionAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeLinuxDistributionAsync();
    const binary = new DevelopmentBinary(folder.path, new ScriptedRunnerFixture(), "linux", "x64");

    await DevelopmentBinaryTests.prepareAsync(binary);
    await writeFile(path.join(binary.packageFolder, "package.json"), "stale");
    await DevelopmentBinaryTests.prepareAsync(binary);

    Assert.areEqual(path.join(folder.path, "_build", "development-package"), binary.packageFolder);
    Assert.areEqual(`${JSON.stringify({
      name: "sample-app",
      productName: "Sample App",
      version: "1.2.3",
      private: true,
      main: "../../node_modules/@noldova/desktop.electron/main.js"
    }, null, 2)}
`, await readFile(path.join(binary.packageFolder, "package.json"), "utf8"));
  }

  @TestMethod
  public async installsElectronsBinaryWhenItsDistributionIsMissingAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    const runner = new ScriptedRunnerFixture(async () => {
      await folder.writeLinuxDistributionAsync();
      return ScriptedRunnerFixture.SUCCESS;
    });

    const result = await DevelopmentBinaryTests.prepareAsync(new DevelopmentBinary(folder.path, runner, "linux", "x64"));

    Assert.areEqual(`${path.join(folder.output, "sample-app")} ${DevelopmentBinaryTests.PREPARING}`, result);
    Assert.areEqual(`${path.basename(process.execPath)} ${path.join(folder.path, "node_modules", "electron", "install.js")}`, runner.captured.join("|"));
  }

  @TestMethod
  public async stopsWhenElectronsInstallerFailsAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    const installer = path.join(folder.path, "node_modules", "electron", "install.js");
    const runner = new ScriptedRunnerFixture(() => new ProcessResult(1, String.empty, "no network\n"));

    const error = await Assert.throwsAsync(() => new DevelopmentBinary(folder.path, runner, "linux", "x64").prepareAsync(new PassThrough()), BuildException);

    Assert.areEqual(`"${process.execPath} ${installer}" failed with 1: no network`, error.message);
  }

  @TestMethod
  public async relabelsTheWindowsExecutableWithTheProductAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeWindowsDistributionAsync(true);

    const result = await DevelopmentBinaryTests.prepareAsync(new DevelopmentBinary(folder.path, new ScriptedRunnerFixture(), "win32", "x64"));

    const binary = path.join(folder.output, "Sample App.exe");
    const strings = DevelopmentFolderFixture.readWindowsStrings(await readFile(binary));
    Assert.areEqual(`${binary} ${DevelopmentBinaryTests.PREPARING}`, result);
    Assert.areEqual("Sample|Sample App|Sample App|Sample App.exe|Sample App.exe|1.2.3|1.2.3", [
      strings["CompanyName"], strings["FileDescription"], strings["ProductName"], strings["InternalName"], strings["OriginalFilename"], strings["FileVersion"], strings["ProductVersion"]
    ].join("|"));
    Assert.isFalse(existsSync(path.join(folder.output, "electron.exe")));
  }

  @TestMethod
  public async refusesAWindowsExecutableWithoutVersionInformationAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeWindowsDistributionAsync(false);

    const error = await Assert.throwsAsync(() => new DevelopmentBinary(folder.path, new ScriptedRunnerFixture(), "win32", "x64").prepareAsync(new PassThrough()), BuildException);

    Assert.areEqual("Electron's executable carries no version information to relabel.", error.message);
  }

  @TestMethod
  @PlatformFixture.windowsOnly()
  public async preparesAgainWhileAnotherProgramStillHoldsAFileInTheOldFolderAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeWindowsDistributionAsync(true);
    const binary = new DevelopmentBinary(folder.path, new ScriptedRunnerFixture(), "win32", "x64");
    await DevelopmentBinaryTests.prepareAsync(binary);
    await writeFile(path.join(folder.output, "development-app.sha256"), "stale");
    await using held = await HeldFileFixture.holdAsync(path.join(folder.output, "Sample App.exe"), folder.output);

    const result = await DevelopmentBinaryTests.prepareAsync(binary);

    Assert.areEqual(`${path.join(folder.output, "Sample App.exe")} ${DevelopmentBinaryTests.PREPARING}`, result);
    Assert.areEqual("EBUSY", held.blocked.join(","));
    Assert.areNotEqual("stale", await readFile(path.join(folder.output, "development-app.sha256"), "utf8"));
  }

  @TestMethod
  public async retriesRemovingTheOldFolderWhileSomethingHoldsItForAMomentAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeLinuxDistributionAsync();
    const binary = new DevelopmentBinary(folder.path, new ScriptedRunnerFixture(), "linux", "x64");
    await DevelopmentBinaryTests.prepareAsync(binary);
    await writeFile(path.join(folder.output, "development-app.sha256"), "stale");
    using held = new BrieflyHeldFileFixture(folder.output, 5000);

    const result = await DevelopmentBinaryTests.prepareAsync(binary);

    Assert.areEqual(`${path.join(folder.output, "sample-app")} ${DevelopmentBinaryTests.PREPARING}`, result);
    Assert.areEqual(JSON.stringify([10_500]), JSON.stringify(held.removals));
  }

  @TestMethod
  public async namesTheOldFolderWhenSomethingHoldsItLongerThanItsRetriesWaitAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeLinuxDistributionAsync();
    const binary = new DevelopmentBinary(folder.path, new ScriptedRunnerFixture(), "linux", "x64");
    await DevelopmentBinaryTests.prepareAsync(binary);
    await writeFile(path.join(folder.output, "development-app.sha256"), "stale");
    using held = new BrieflyHeldFileFixture(folder.output, 11_000);

    const error = await Assert.throwsAsync(() => binary.prepareAsync(new PassThrough()), BuildException);

    Assert.areEqual(`The old development binary in ${folder.output} could not be removed, because another program still holds it: Error: EPERM: operation not permitted, unlink '${folder.output}'
Close what holds it and run again.`, error.message);
    Assert.areEqual(JSON.stringify([10_500]), JSON.stringify(held.removals));
  }

  @TestMethod
  public async passesOnARemovalFailureThatNoOtherProgramCausesAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeLinuxDistributionAsync();
    const binary = new DevelopmentBinary(folder.path, new ScriptedRunnerFixture(), "linux", "x64");
    await DevelopmentBinaryTests.prepareAsync(binary);
    await writeFile(path.join(folder.output, "development-app.sha256"), "stale");
    using held = new BrieflyHeldFileFixture(folder.output, 11_000, "EACCES");

    const error = await Assert.throwsAsync(() => binary.prepareAsync(new PassThrough()), Error);

    Assert.areEqual(`EACCES: operation not permitted, unlink '${folder.output}'`, error.message);
    Assert.isFalse(error instanceof BuildException);
    Assert.areEqual(JSON.stringify([10_500]), JSON.stringify(held.removals));
  }

  @TestMethod
  public async relabelsTheMacBundleItsHelpersAndItsIconThenSignsItAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeMacDistributionAsync();
    const runner = new ScriptedRunnerFixture();

    const result = await DevelopmentBinaryTests.prepareAsync(new DevelopmentBinary(folder.path, runner, "darwin", "arm64"));

    const bundle = path.join(folder.output, "Sample App.app");
    const frameworks = path.join(bundle, "Contents", "Frameworks");
    Assert.areEqual(`${path.join(bundle, "Contents", "MacOS", "Sample App")} ${DevelopmentBinaryTests.PREPARING}`, result);
    Assert.isTrue(existsSync(path.join(frameworks, "Sample App Helper.app", "Contents", "MacOS", "Sample App Helper")));
    Assert.isTrue(existsSync(path.join(frameworks, "Sample App Helper (GPU).app", "Contents", "MacOS", "Sample App Helper (GPU)")));
    Assert.isTrue(existsSync(path.join(frameworks, "Electron Framework.framework")));
    Assert.isFalse(existsSync(path.join(bundle, "Contents", "Resources", "electron.icns")));
    Assert.isFalse(existsSync(path.join(folder.output, "Sample App.iconset")));
    const identifiers = runner.captured.filter(t => t.startsWith("plutil -replace CFBundleIdentifier -string ")).map(t => t.split(" ")[4] ?? String.empty);
    const [main] = identifiers;
    Assert.areEqual(3, identifiers.length);
    Assert.isTrue(Object.isString(main) && main.startsWith("com.example.sample.development."), identifiers.join(","));
    Assert.areEqual(`${main}.helper,${main}.helper.gpu`, identifiers.slice(1).toSorted().join(","));
    Assert.areEqual(9, runner.captured.filter(t => t.startsWith("sips -z ")).length);
    Assert.isTrue(runner.captured.includes(`iconutil --convert icns --output ${path.join(bundle, "Contents", "Resources", "sample-app.icns")} ${path.join(folder.output, "Sample App.iconset")}`));
    Assert.isTrue(runner.captured.includes(`plutil -replace CFBundleIconFile -string sample-app.icns ${path.join(bundle, "Contents", "Info.plist")}`), runner.captured.join("\n"));
    Assert.areEqual(`codesign --force --deep --sign - ${bundle}`, runner.captured.at(-1));
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async keepsTheFrameworksLinksWhenItPreparesFromACleanFolderAndAgainOverTheOldOneAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeMacDistributionAsync(true);
    const binary = new DevelopmentBinary(folder.path, new ScriptedRunnerFixture(), "darwin", "arm64");
    const framework = path.join(folder.output, "Sample App.app", "Contents", "Frameworks", "Electron Framework.framework");

    await DevelopmentBinaryTests.prepareAsync(binary);
    const clean = await DevelopmentBinaryTests.readLinksAsync(framework);
    await writeFile(path.join(folder.output, "development-app.sha256"), "stale");
    const again = await DevelopmentBinaryTests.prepareAsync(binary);
    const over = await DevelopmentBinaryTests.readLinksAsync(framework);

    const expected = "A|Versions/Current/Electron Framework|Versions/Current/Resources|<plist/>";
    Assert.areEqual(expected, clean);
    Assert.isTrue(again.endsWith(DevelopmentBinaryTests.PREPARING), again);
    Assert.areEqual(expected, over);
  }

  @TestMethod
  public async stopsWhenAMacCommandFailsAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeMacDistributionAsync();
    const runner = new ScriptedRunnerFixture(t => t === "codesign" ? new ProcessResult(1, String.empty, "refused\n") : ScriptedRunnerFixture.SUCCESS);

    const error = await Assert.throwsAsync(() => new DevelopmentBinary(folder.path, runner, "darwin", "arm64").prepareAsync(new PassThrough()), BuildException);

    Assert.areEqual(`"codesign --force --deep --sign - ${path.join(folder.output, "Sample App.app")}" failed with 1: refused`, error.message);
  }

  @TestMethod
  public async refusesAPlatformItCannotPrepareAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();

    const error = await Assert.throwsAsync(() => new DevelopmentBinary(folder.path, new ScriptedRunnerFixture(), "aix", "ppc64").prepareAsync(new PassThrough()), BuildException);

    Assert.areEqual("The development binary is supported on Windows, macOS and Linux only.", error.message);
  }

  @TestMethod
  public async failsAsAProgramInAFolderWithoutAnAppAsync(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-development-program-");
    try {
      const run = await ProgramRunFixture.runAsync(import.meta.resolve("../../../src/services/desktop/development-binary.js"), [], folder);

      Assert.areEqual(1, run.exitCode);
      Assert.isTrue(run.output.includes("The root package.json must declare a version of the form major.minor.patch"), run.output);
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 25 });
    }
  }

  private static async prepareAsync(binary: DevelopmentBinary): Promise<string> {
    const report = new PassThrough();
    const executable = await binary.prepareAsync(report);
    return `${executable} ${String(report.read(report.readableLength) ?? String.empty)}`;
  }

  private static async readLinksAsync(framework: string): Promise<string> {
    const links = await Promise.all([["Versions", "Current"], ["Electron Framework"], ["Resources"]].map(t => readlink(path.join(framework, ...t))));
    return [...links, await readFile(path.join(framework, "Resources", "Info.plist"), "utf8")].join("|");
  }
}
