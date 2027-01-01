/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from "node:crypto";
import { PassThrough } from "node:stream";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { PackageContents } from "../../../src/models/packaging/package-contents.js";
import { PackageReport } from "../../../src/models/packaging/package-report.js";
import { ProcessResult } from "../../../src/models/processes/process-result.js";
import { Resources } from "../../../src/resources.js";
import { ReleaseInstall } from "../../../src/services/commands/release-install.js";
import { PackageLayout } from "../../../src/services/packaging/package-layout.js";
import { CommandRunFixture } from "../../fixtures/command-run.fixture.js";
import { InstalledAppFixture } from "../../fixtures/installed-app.fixture.js";
import { PackedEngineFixture } from "../../fixtures/packed-engine.fixture.js";
import { RecordingTemporaryFolderFixture } from "../../fixtures/recording-temporary-folder.fixture.js";
import { SmokeRunnerFixture } from "../../fixtures/smoke-runner.fixture.js";

@TestClass
export class ReleaseInstallTests {
  private static readonly VERSION: string = "1.2.3-internal.7";
  private static readonly NAME: string = "SampleApp-1.2.3-internal.7-macos-arm64.pkg";
  private static readonly SHA256: string = createHash("sha256").update("package").digest("hex");

  @TestMethod
  public async installsThePackageOfTheVersionTheRunPackagedOnceItsChecksumMatchesAsync(): Promise<void> {
    await using app = await ReleaseInstallTests.createAppAsync(`${ReleaseInstallTests.SHA256}  ${ReleaseInstallTests.NAME}\n`);
    const runner = new SmokeRunnerFixture();
    runner.answer = (name, commandArguments) => name === "sudo" && commandArguments.includes("installer") ? new ProcessResult(1, String.empty, "installer: refused") : null;

    const result = await ReleaseInstallTests.runAsync(app, "darwin", runner);

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.startsWith(`Checked ${ReleaseInstallTests.NAME}, the file the release publishes: its SHA-256 is ${ReleaseInstallTests.SHA256}.\n`), result.output);
    Assert.isTrue(result.output.includes("installer: refused"), result.output);
    Assert.isTrue(runner.captured.some(t => t.startsWith("sudo --non-interactive installer -pkg ") && t.endsWith(`${ReleaseInstallTests.NAME} -target /`)), runner.captured.join("\n"));
  }

  @TestMethod
  public async refusesAReleaseWithoutItsReportBeforeInstallationAsync(): Promise<void> {
    await using app = await ReleaseInstallTests.createAppAsync(`${ReleaseInstallTests.SHA256}  ${ReleaseInstallTests.NAME}\n`, false);
    const runner = new SmokeRunnerFixture();
    const result = await ReleaseInstallTests.runAsync(app, "darwin", runner);
    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.includes(Resources.formatReportMissing("macos-arm64")), result.output);
    Assert.areEqual(0, runner.captured.length);
  }

  @TestMethod
  public async installsNothingWhenThePackageIsNotTheOneItsChecksumNamesAsync(): Promise<void> {
    await using other = await ReleaseInstallTests.createAppAsync(`${"0".repeat(64)}  ${ReleaseInstallTests.NAME}\n`);
    await using missing = await ReleaseInstallTests.createAppAsync(null);
    const runner = new SmokeRunnerFixture();

    const mismatched = await ReleaseInstallTests.runAsync(other, "darwin", runner);
    const unread = await ReleaseInstallTests.runAsync(missing, "darwin", runner);

    Assert.areEqual(1, mismatched.exitCode);
    Assert.areEqual(Resources.formatOutputLine(Resources.formatChecksumMismatch(`${ReleaseInstallTests.NAME}.sha256`, ReleaseInstallTests.NAME)), mismatched.output);
    Assert.areEqual(1, unread.exitCode);
    Assert.areEqual(Resources.formatOutputLine(Resources.formatReleaseInstallFilesUnreadable(ReleaseInstallTests.NAME, new PackageLayout(missing.path).output)), unread.output);
    Assert.areEqual(0, runner.captured.length);
  }

  @TestMethod
  public async refusesAnAppWithoutAnInstallFolderAnotherSystemOrPackagesWithoutTheirContentsAsync(): Promise<void> {
    await using foldered = await ReleaseInstallTests.createAppAsync(null);
    await using plain = await InstalledAppFixture.createAsync();
    await using empty = await InstalledAppFixture.createAsync();
    await ReleaseInstallTests.writeContentsAsync(plain);

    const results = [await ReleaseInstallTests.runAsync(foldered, "linux"), await ReleaseInstallTests.runAsync(plain, "darwin"), await ReleaseInstallTests.runAsync(empty, "darwin")];

    Assert.areEqual([Resources.smokeMacInstallerNotFoldered, Resources.smokeMacInstallerNotFoldered, Resources.formatPackageContentsUnreadable(new PackageLayout(empty.path).contents)]
      .map(t => `1 ${t}\n`).join(String.empty), results.map(t => `${t.exitCode} ${t.output}`).join(String.empty));
  }

  @TestMethod
  public async throwsAFailureThatIsNotTheBuildsOwnAsync(): Promise<void> {
    await using app = await ReleaseInstallTests.createAppAsync(`${ReleaseInstallTests.SHA256}  ${ReleaseInstallTests.NAME}\n`);
    const failure = new Error("no temporary folder");
    const folders = new RecordingTemporaryFolderFixture(app.path, failure);

    const error = await Assert.throwsAsync(() => new ReleaseInstall(app.path, "darwin", "arm64", new SmokeRunnerFixture(), folders, {}, new PassThrough()).runAsync([]), Error);

    Assert.areEqual(failure, error);
  }

  @TestMethod
  public async answersAnArgumentWithItsUsageAsync(): Promise<void> {
    await using app = await InstalledAppFixture.createAsync();

    const result = await ReleaseInstallTests.runAsync(app, "darwin", new SmokeRunnerFixture(), ["now"]);

    Assert.areEqual(2, result.exitCode);
    Assert.areEqual(Resources.releaseInstallUsage, result.output);
  }

  private static async createAppAsync(checksum: string | null, withReport: boolean = true): Promise<InstalledAppFixture> {
    const app = await InstalledAppFixture.createAsync({ installFolder: "Sample Makers" });
    await ReleaseInstallTests.writeContentsAsync(app);
    if (withReport)
      await new PackageReport("macos-arm64", true, true).writeAsync(new PackageLayout(app.path).report);
    await app.writeAppFileAsync(`_build/package/out/${ReleaseInstallTests.NAME}`, "package");
    if (!Object.isNull(checksum))
      await app.writeAppFileAsync(`_build/package/out/${ReleaseInstallTests.NAME}.sha256`, checksum);
    return app;
  }

  private static async writeContentsAsync(app: InstalledAppFixture): Promise<void> {
    await new PackageContents(ReleaseInstallTests.VERSION, [], [], false, PackedEngineFixture.create()).writeAsync(await app.writeAppFileAsync(`_build/package/${Resources.packageContentsFile}`, String.empty));
  }

  private static async runAsync(app: InstalledAppFixture, platform: string, runner: SmokeRunnerFixture = new SmokeRunnerFixture(), installArguments: readonly string[] = []):
    Promise<CommandRunFixture> {
    const output = new PassThrough();
    const chunks: string[] = [];
    output.on("data", (t: Buffer) => chunks.push(t.toString()));
    const exitCode = await new ReleaseInstall(app.path, platform, "arm64", runner, new RecordingTemporaryFolderFixture(app.path), {}, output).runAsync(installArguments);
    return new CommandRunFixture(exitCode, chunks.join(String.empty));
  }
}
