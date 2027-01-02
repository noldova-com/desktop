/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync, rmSync, writeFileSync } from "node:fs";
import { mkdir, readdir, readFile, readlink, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { PassThrough } from "node:stream";
import { mock } from "node:test";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { FolderCreation } from "../../../src/services/files/folder-creation.js";
import { BuildException } from "../../../src/exceptions/build.exception.js";
import { PackageContents } from "../../../src/models/packaging/package-contents.js";
import { PackedModule } from "../../../src/models/packaging/packed-module.js";
import { PackageReport } from "../../../src/models/packaging/package-report.js";
import { ProcessResult } from "../../../src/models/processes/process-result.js";
import { Resources } from "../../../src/resources.js";
import { PackageSmoke } from "../../../src/services/commands/package-smoke.js";
import { AppImageCopyRunnerFixture } from "../../fixtures/app-image-copy-runner.fixture.js";
import { FolderFixture } from "../../fixtures/folder.fixture.js";
import { InstalledAppFixture } from "../../fixtures/installed-app.fixture.js";
import { PausedClockFixture } from "../../fixtures/paused-clock.fixture.js";
import { RecordingTemporaryFolderFixture } from "../../fixtures/recording-temporary-folder.fixture.js";
import { ScriptedRunnerFixture } from "../../fixtures/scripted-runner.fixture.js";
import { SmokeProcessFixture } from "../../fixtures/smoke-process.fixture.js";
import { SmokeRunnerFixture } from "../../fixtures/smoke-runner.fixture.js";
import { WatchPathsFixture } from "../../fixtures/watch-paths.fixture.js";

class FuseWireRunner extends SmokeRunnerFixture {
  private readonly wire: readonly number[];

  public constructor(wire: readonly number[]) {
    super();
    this.wire = wire;
  }

  public override async captureAsync(command: string, commandArguments: readonly string[], directory: string, timeout: number, environment?: NodeJS.ProcessEnv):
    Promise<ProcessResult> {
    const result = await super.captureAsync(command, commandArguments, directory, timeout, environment);
    if (path.basename(command) === `${SmokeRunnerFixture.FILE_NAME}-1.2.3-linux-x64.AppImage`)
      await writeFile(path.join(directory, "squashfs-root", SmokeRunnerFixture.SLUG), Buffer.concat([Buffer.from("electron-program-"), Resources.electronFuseSentinel, Buffer.from(this.wire)]));
    return result;
  }
}

class LastingSmokeRunner extends SmokeRunnerFixture {
  public static readonly PROGRAM: number = 4545;
  public static readonly HOST: number = 4646;
  public static readonly REPLACEMENT: number = 4747;
  public static readonly BACKGROUND: string = `${SmokeRunnerFixture.SLUG}-background`;

  private backgroundData: string = String.empty;

  public readonly background: SmokeProcessFixture = new SmokeProcessFixture(4848, null, () => undefined);
  public backgroundVersion: string = "1.2.3";
  public backgroundLog: string = "started\n";
  public backgroundAnswers: boolean = true;
  public replacementChecks: number = 0;
  public replacementRuns: boolean = true;

  public attachAnswer: string = JSON.stringify({ processId: LastingSmokeRunner.PROGRAM, replay: "ready\r\ngot:before\r\n", live: "got:after\r\n" });

  public constructor() {
    super();
    this.modules = [{ id: "clock", state: "Active", cause: String.empty }];
  }

  public override async captureAsync(command: string, commandArguments: readonly string[], directory: string, timeout: number, environment?: NodeJS.ProcessEnv):
    Promise<ProcessResult> {
    const data = this.data ?? String.empty;
    if (path.basename(command) === LastingSmokeRunner.BACKGROUND)
      return this.answerBackground(commandArguments);
    if (commandArguments.includes("clock.startProgram")) {
      this.captured.push(commandArguments.slice(1, 4).join(" "));
      this.running.add(LastingSmokeRunner.PROGRAM);
      this.running.add(LastingSmokeRunner.HOST);
      await writeFile(path.join(data, "discovery", "terminal-host.json"), JSON.stringify({ processId: LastingSmokeRunner.HOST }));
      return new ProcessResult(0, JSON.stringify({ processId: LastingSmokeRunner.PROGRAM }), String.empty);
    }
    if (commandArguments.includes("clock.attachProgram")) {
      this.captured.push(commandArguments.slice(1, 3).join(" "));
      return new ProcessResult(0, this.attachAnswer, String.empty);
    }
    if (commandArguments.includes("clock.stopProgram")) {
      this.captured.push(commandArguments.slice(1, 3).join(" "));
      this.running.delete(LastingSmokeRunner.PROGRAM);
      return new ProcessResult(0, "null", String.empty);
    }
    return await super.captureAsync(command, commandArguments, directory, timeout, environment);
  }

  public override async startAsync(command: string, commandArguments: readonly string[], directory: string, log: string): Promise<SmokeProcessFixture> {
    if (path.basename(command) !== LastingSmokeRunner.BACKGROUND)
      return await super.startAsync(command, commandArguments, directory, log);
    this.backgroundData = commandArguments.at(-1) ?? String.empty;
    this.captured.push(`background ${commandArguments.slice(0, -1).join(" ")}`);
    await mkdir(path.join(this.backgroundData, "logs"), { recursive: true });
    await writeFile(path.join(this.backgroundData, "logs", "runtime.log"), this.backgroundLog);
    return this.background;
  }

  public override isRunning(processId: number): boolean {
    if (processId !== LastingSmokeRunner.REPLACEMENT)
      return super.isRunning(processId);
    this.replacementChecks += 1;
    return this.replacementRuns && this.replacementChecks > 1 && !(this.main?.hasExited ?? true);
  }

  public override kill(processId: number): void {
    super.kill(processId);
    if (processId === SmokeRunnerFixture.RUNTIME)
      writeFileSync(path.join(this.data ?? String.empty, "discovery", "runtime.json"), JSON.stringify({ processId: LastingSmokeRunner.REPLACEMENT }));
  }

  private answerBackground(commandArguments: readonly string[]): ProcessResult {
    if (commandArguments[0] === "terminal-host")
      return new ProcessResult(2, String.empty, "Usage");
    if (!commandArguments.includes("status"))
      return new ProcessResult(64, String.empty, "refused");
    if (!this.backgroundAnswers)
      return new ProcessResult(3, String.empty, "no runtime");
    return new ProcessResult(0, JSON.stringify({ build: { productVersion: this.backgroundVersion }, dataDirectory: this.backgroundData, modules: this.modules }), String.empty);
  }
}

@TestClass
export class PackageSmokeTests {
  private static readonly APP_IMAGE: string = "_build/package/out/SampleApp-1.2.3-linux-x64.AppImage";
  private static readonly ELF: Buffer = Buffer.from([0x7f, 0x45, 0x4c, 0x46, 0x02, 0x01, 0x01]);
  private static readonly RENDERER: number = SmokeRunnerFixture.MAIN + 2;
  private static readonly OTHER_USER: string = "noldova-smoke";
  private static readonly OTHER_APP: number = 5150;
  private static readonly SUCCEEDED: ProcessResult = new ProcessResult(0, String.empty, String.empty);
  private static readonly ACCOUNT: string = "noldova-smoke 36";
  private static readonly DEBUG_ENABLED: string = "Enabled";
  private static readonly DEBUG_DISABLED: string = "Disabled";
  private static readonly HELD_REFUSED: string = Resources.formatSmokeHeldUninstallRefused(29_000);
  private static readonly RESTRICTION: string = "/proc/sys/kernel/apparmor_restrict_unprivileged_userns";

  @TestMethod
  public async answersAnotherOptionOrMoreThanOneWithItsUsageAsync(): Promise<void> {
    for (const smokeArguments of [["--quick"], ["--remove-leftover", "--remove-leftover"], ["--deb", "--remove-leftover"], ["--deb", "--no-sandbox", "--require-sandbox"],
      ["--no-sandbox", "--deb"], ["--pkg", "--no-sandbox"], ["--pkg", "--deb"], ["--deb", "--pkg"],
      ["--running-app", "--no-sandbox"], ["--deb", "--running-app"], ["--pkg", "--running-app"], ["--other-user"], ["--passes", "2"], ["--deb", "--running-app", "--other-user"],
      ["--running-app", "--passes"], ["--running-app", "--passes", "0"], ["--running-app", "--passes", "21"], ["--running-app", "--passes", "02"], ["--running-app", "--passes", "x"],
      ["--running-app", "--other-user", "--other-user"], ["--running-app", "--passes", "2", "--other-user"], ["--running-app", "--other-user", "--passes", "2", "3"]]) {
      const result = await PackageSmokeTests.runAsync(tmpdir(), smokeArguments);

      Assert.areEqual(2, result.exitCode);
      Assert.areEqual(Resources.smokeUsage, result.output);
    }
  }

  @TestMethod
  public async findsNothingLeftOverOutsideWindowsAsync(): Promise<void> {
    const runner = new ScriptedRunnerFixture();

    const result = await PackageSmokeTests.runAsync(tmpdir(), ["--remove-leftover"], runner);

    Assert.areEqual(0, result.exitCode);
    Assert.areEqual(`${Resources.smokeNothingLeft}\n`, result.output);
    Assert.areEqual(0, runner.captured.length);
  }

  @TestMethod
  public async reportsAnAppItCannotReadWithoutCreatingAFolderAsync(): Promise<void> {
    await using parent = await PackageSmokeTests.createParentAsync();
    const folders = new RecordingTemporaryFolderFixture(parent.path);

    const result = await PackageSmokeTests.runAsync(path.join(parent.path, "missing"), [], new ScriptedRunnerFixture(), folders);

    Assert.areEqual(1, result.exitCode);
    Assert.areEqual(`${Resources.rootVersionInvalid}\n`, result.output);
    Assert.areEqual(0, folders.created.length);
  }

  @TestMethod
  public async removesItsFolderAfterAPackageThatDoesNotUnpackAsync(): Promise<void> {
    await using app = await InstalledAppFixture.createAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    await app.writeAppFileAsync(PackageSmokeTests.APP_IMAGE, "package");
    const folders = new RecordingTemporaryFolderFixture(parent.path);
    const runner = new ScriptedRunnerFixture();

    const result = await PackageSmokeTests.runAsync(app.path, [], runner, folders, { WINDOWS_PUBLISHER: "CN=Sample" });

    Assert.areEqual(1, result.exitCode);
    Assert.areEqual(1, runner.captured.length);
    Assert.isTrue(runner.captured[0]?.startsWith("SampleApp-1.2.3-linux-x64.AppImage --appimage-extract") ?? false, runner.captured.join("|"));
    Assert.areEqual(JSON.stringify(folders.created), JSON.stringify(folders.removed));
    Assert.isFalse(folders.created.some(t => existsSync(t)));
  }

  @TestMethod
  public async reportsAFolderItCannotRemoveAsync(): Promise<void> {
    await using app = await InstalledAppFixture.createAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    await app.writeAppFileAsync(PackageSmokeTests.APP_IMAGE, "package");
    const folders = new RecordingTemporaryFolderFixture(parent.path, null, new Error("the folder is in use"));

    const result = await PackageSmokeTests.runAsync(app.path, [], new ScriptedRunnerFixture(), folders);

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.endsWith(`Cleaning up failed:\nThe smoke's folder ${folders.created[0] ?? String.empty} could not be removed: Error: the folder is in use\n`), result.output);
  }

  @TestMethod
  public async removesItsFolderAndThrowsAFailureThatIsNotTheSmokesOwnAsync(): Promise<void> {
    await using app = await InstalledAppFixture.createAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const folders = new RecordingTemporaryFolderFixture(parent.path);
    const smoke = new PackageSmoke(app.path, "linux", "x64", new ScriptedRunnerFixture(), folders, "/proc", {}, new PassThrough());

    const error = await Assert.throwsAsync(() => smoke.runAsync([]), Error);

    Assert.isFalse(error instanceof BuildException, error.message);
    Assert.areEqual(1, folders.removed.length);
  }

  @TestMethod
  public async throwsAFailureToCreateItsFolderAsync(): Promise<void> {
    await using app = await InstalledAppFixture.createAsync();
    const failure = new Error("no space left");
    const smoke = new PackageSmoke(app.path, "linux", "x64", new ScriptedRunnerFixture(), new RecordingTemporaryFolderFixture(tmpdir(), failure), "/proc", {}, new PassThrough());

    const error = await Assert.throwsAsync(() => smoke.runAsync([]), Error);

    Assert.areEqual(failure, error);
  }

  @TestMethod
  public async removesWhatAnEarlierRunLeftInstalledOnWindowsAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const installed = path.join(parent.path, "local", "Programs", SmokeRunnerFixture.SLUG);
    const bin = path.join(installed, "bin");
    await mkdir(installed, { recursive: true });
    await writeFile(path.join(installed, "left.txt"), "left");
    const runner = new SmokeRunnerFixture();
    runner.userPath = `${SmokeRunnerFixture.PATH};${bin}`;

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, ["--remove-leftover"], PackageSmokeTests.windowsEnvironment(parent.path));

    Assert.areEqual(0, result.exitCode, result.output);
    Assert.areEqual(Resources.formatOutputLine(Resources.formatLeftoverRemoved([installed, Resources.formatUserPathEntry(bin)])), result.output);
    Assert.isFalse(existsSync(installed));
    Assert.areEqual(SmokeRunnerFixture.PATH, runner.userPath);
  }

  @TestMethod
  public async smokesAWindowsInstallThroughPowerShellAndUninstallsItAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const installed = path.join(parent.path, "local", "Programs", SmokeRunnerFixture.SLUG);
    const bin = path.join(installed, "bin");
    const runner = new SmokeRunnerFixture();
    runner.publisher = "CN=Sample";
    const paths: string[] = [];
    runner.answer = (name, _, environment) => {
      if (name === "pwsh")
        paths.push(environment?.["PATH"] ?? String.empty);
      return null;
    };
    const environment: NodeJS.ProcessEnv = { ...PackageSmokeTests.windowsEnvironment(parent.path), WINDOWS_PUBLISHER: "CN=Sample" };

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, [], environment);

    Assert.areEqual(0, result.exitCode, result.output);
    Assert.isFalse(runner.started.some(t => t.includes("--use-mock-keychain")));
    Assert.areEqual([
      Resources.formatOutputLine(Resources.smokeNothingLeft),
      Resources.formatSmokeCookieEncryption(false),
      Resources.formatOutputLine(Resources.publisherMatchVerified),
      Resources.formatOutputLine(Resources.unpackedNoneVerified),
      Resources.formatOutputLine(Resources.engineLicensesVerified),
      Resources.formatOutputLine(Resources.formatPackagedOnce(0, 0)),
      Resources.formatSmokePathHolds(Resources.smokePathHoldsIntro, bin),
      Resources.formatSmokeNoRuntimeBeforeStart(SmokeRunnerFixture.SLUG),
      Resources.formatSmokeStatusReported(SmokeRunnerFixture.SLUG, Resources.smokeMomentAfterStart, "1.2.3", result.data),
      Resources.formatOutputLine(Resources.packagedModulesNone),
      Resources.formatOutputLine(Resources.formatWindowShown(SmokeRunnerFixture.PRODUCT_NAME)),
      Resources.formatSmokeStatusReported(SmokeRunnerFixture.SLUG, Resources.smokeMomentPowerShell, "1.2.3", result.data),
      Resources.formatOutputLine(Resources.formatShortcutRestored(PackageSmokeTests.shortcutIn(parent.path))),
      Resources.smokeMainQuit,
      Resources.smokeRuntimeStopped,
      Resources.formatOutputLine(Resources.formatShortcutRemoved(PackageSmokeTests.shortcutIn(parent.path))),
      Resources.formatOutputLine(Resources.formatShortcutUpdated(PackageSmokeTests.shortcutIn(parent.path))),
      Resources.formatSmokePathHolds(Resources.smokePathHoldsAgainIntro, bin),
      Resources.formatOutputLine(Resources.formatOtherShortcutsKept([PackageSmokeTests.shortcutIn(parent.path)])),
      Resources.smokeUninstalled
    ].join(String.empty), PackageSmokeTests.withoutTimes(result.output));
    Assert.isTrue(result.output.includes(` s: ${path.join(installed, `${SmokeRunnerFixture.PRODUCT_NAME}.exe`)}\n`), result.output);
    Assert.isTrue(runner.captured.includes(`pwsh -NoProfile -NonInteractive -Command ${Resources.formatPowerShellStatusLine(SmokeRunnerFixture.SLUG,
      path.join(result.folder, "device"), result.data)}`), runner.captured.join("\n"));
    Assert.areEqual(`${bin};/usr/bin`, paths.join("|"));
    Assert.isTrue(Object.isUndefined(environment["WINDOWS_PUBLISHER"]));
    Assert.areEqual(SmokeRunnerFixture.PATH, runner.userPath);
    Assert.isFalse(existsSync(installed));
  }

  @TestMethod
  public async refusesAPathThatHoldsTheCommandOtherThanOnceOrChangesAfterTheUninstallAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const bin = path.join(parent.path, "local", "Programs", SmokeRunnerFixture.SLUG, "bin");
    const unlisted = new SmokeRunnerFixture();
    unlisted.addsToPath = false;
    const kept = new SmokeRunnerFixture();
    kept.uninstallKeepsPath = true;

    const missing = await PackageSmokeTests.smokeAsync(app, parent.path, "win32", unlisted, [], PackageSmokeTests.windowsEnvironment(parent.path));
    const changed = await PackageSmokeTests.smokeAsync(app, parent.path, "win32", kept, [], PackageSmokeTests.windowsEnvironment(parent.path));

    Assert.areEqual(1, missing.exitCode);
    Assert.isTrue(missing.output.endsWith(Resources.formatOutputLine(Resources.formatSmokePathCount(bin, 0, SmokeRunnerFixture.PATH))), missing.output);
    Assert.areEqual(1, changed.exitCode);
    Assert.isTrue(changed.output.endsWith(Resources.formatOutputLine(Resources.formatSmokePathChanged(`${SmokeRunnerFixture.PATH};${bin}`, SmokeRunnerFixture.PATH))),
      changed.output);
  }

  @TestMethod
  public async refusesAWindowsAppWhoseFirstNotificationBringsNoShortcutBackAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const silent = new SmokeRunnerFixture();
    silent.restoresShortcut = false;
    const open = new SmokeRunnerFixture();
    open.closeAnswer = "False";
    const ended = new SmokeRunnerFixture();
    ended.endsWithWindow = true;
    const smokeAsync = (runner: SmokeRunnerFixture): Promise<{ readonly exitCode: number; readonly output: string }> => PausedClockFixture.withoutPausesAsync(
      () => PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, [], PackageSmokeTests.windowsEnvironment(parent.path)), Resources.smokePollInterval);

    const late = await smokeAsync(silent);
    const refused = await smokeAsync(open);
    const gone = await smokeAsync(ended);

    const intro = `The app didn't put ${PackageSmokeTests.shortcutIn(parent.path)} back with its first notification, after its window closed: `;
    Assert.areEqual(1, late.exitCode);
    Assert.isTrue(late.output.includes(`${intro}none came within 60 seconds\n`), late.output);
    Assert.areEqual(1, refused.exitCode);
    Assert.isTrue(refused.output.includes(`${intro}its window wasn't closed, as powershell.exe exited with 0: False`), refused.output);
    Assert.areEqual(1, gone.exitCode);
    Assert.isTrue(gone.output.includes(`${intro}the main process ended with the window: ${Resources.formatProcessExited(0)}\n`), gone.output);
  }

  @TestMethod
  public async smokesAWindowsAppWhoseTrayIconIsOffToItsEndWithItsLastWindowAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createTrayAppAsync(false);
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    runner.endsWithWindow = true;

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, [], PackageSmokeTests.windowsEnvironment(parent.path));

    const shortcut = PackageSmokeTests.shortcutIn(parent.path);
    Assert.areEqual(0, result.exitCode, result.output);
    Assert.isTrue(result.output.endsWith([
      Resources.formatSmokeStatusReported(SmokeRunnerFixture.SLUG, Resources.smokeMomentPowerShell, "1.2.3", result.data),
      "The app starts with its tray icon off, and its main process ended with its last window.\n",
      Resources.smokeRuntimeStopped,
      Resources.formatOutputLine(Resources.formatShortcutRemoved(shortcut)),
      Resources.formatOutputLine(Resources.formatShortcutUpdated(shortcut)),
      Resources.formatSmokePathHolds(Resources.smokePathHoldsAgainIntro, path.join(parent.path, "local", "Programs", SmokeRunnerFixture.SLUG, "bin")),
      Resources.formatOutputLine(Resources.formatOtherShortcutsKept([shortcut])),
      Resources.smokeUninstalled
    ].join(String.empty)), result.output);
    Assert.isFalse(runner.captured.some(t => t.includes(" quit")), runner.captured.join("\n"));
  }

  @TestMethod
  public async refusesAWindowsAppWhoseTrayIconIsOffThatDoesNotEndWellWithItsLastWindowAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createTrayAppAsync(false);
    await using parent = await PackageSmokeTests.createParentAsync();
    const staying = new SmokeRunnerFixture();
    const open = new SmokeRunnerFixture();
    open.closeAnswer = "False";
    const failing = new SmokeRunnerFixture();
    failing.endsWithWindow = true;
    failing.windowExitCode = 7;
    const outliving = new SmokeRunnerFixture();
    outliving.endsWithWindow = true;
    outliving.runtimeEndsWithMain = false;
    const smokeAsync = (runner: SmokeRunnerFixture): Promise<{ readonly exitCode: number; readonly output: string }> => PausedClockFixture.withoutPausesAsync(
      () => PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, [], PackageSmokeTests.windowsEnvironment(parent.path)), Resources.smokePollInterval);

    const stayed = await smokeAsync(staying);
    const refused = await smokeAsync(open);
    const failed = await smokeAsync(failing);
    const outlived = await smokeAsync(outliving);

    Assert.areEqual(1, stayed.exitCode);
    Assert.isTrue(stayed.output.includes("The app starts with its tray icon off, but its main process did not exit within 30000 ms after its last window closed:\n"), stayed.output);
    Assert.areEqual(1, refused.exitCode);
    Assert.isTrue(refused.output.includes("The app starts with its tray icon off, so it must end with its last window, but its window wasn't closed, as powershell.exe exited with 0: False"),
      refused.output);
    Assert.areEqual(1, failed.exitCode);
    Assert.isTrue(failed.output.includes(`The main process quit but ${Resources.formatProcessExited(7)}:\n`), failed.output);
    Assert.areEqual(1, outlived.exitCode);
    Assert.isTrue(outlived.output.includes(`The runtime, process ${SmokeRunnerFixture.RUNTIME}, did not stop within`), outlived.output);
  }

  @TestMethod
  public async checksTheNotificationOfAWindowsAppThatTurnsItsTrayIconOnAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createTrayAppAsync(true);
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, [], PackageSmokeTests.windowsEnvironment(parent.path));

    Assert.areEqual(0, result.exitCode, result.output);
    Assert.isTrue(result.output.includes(Resources.formatOutputLine(Resources.formatShortcutRestored(PackageSmokeTests.shortcutIn(parent.path))) + Resources.smokeMainQuit), result.output);
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async leavesTheAppsOwnTargetForTheInstallerToReclaimAsync(isEarlier: boolean): Promise<void> {
    await using app = await InstalledAppFixture.createAsync({ installFolder: "Sample Makers" });
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    runner.installFolder = "Sample Makers";
    const shortcut = PackageSmokeTests.shortcutIn(parent.path);
    const programs = path.join(parent.path, "local", "Programs");
    const folder = isEarlier ? path.join(programs, SmokeRunnerFixture.SLUG) : path.join(programs, runner.installFolder, SmokeRunnerFixture.PRODUCT_NAME);
    const target = path.join(folder, "Sample App.exe").toUpperCase();
    await mkdir(path.dirname(shortcut), { recursive: true });
    await writeFile(shortcut, target);

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, ["--remove-leftover"], PackageSmokeTests.windowsEnvironment(parent.path));

    Assert.areEqual(0, result.exitCode, result.output);
    Assert.areEqual(target, await readFile(shortcut, "utf8"));
  }

  @TestMethod
  @TestData(false, "")
  @TestData(true, "")
  @TestData(false, "--remove-leftover")
  @TestData(true, "--running-app")
  public async namesTheOtherProgramsStartMenuEntryBeforeInstallingAnythingAsync(isEarlier: boolean, option: string): Promise<void> {
    await using app = await InstalledAppFixture.createAsync({ installFolder: "Sample Makers" });
    await app.writeAppFileAsync("_build/package/electron-builder.json", JSON.stringify({ asarUnpack: [] }));
    await app.writeAppFileAsync("_build/package/electron/ffmpeg.dll", "library");
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    runner.installFolder = "Sample Makers";
    const direct = PackageSmokeTests.shortcutIn(parent.path);
    const shortcut = isEarlier ? path.join(path.dirname(direct), runner.installFolder, path.basename(direct)) : direct;
    const program = path.join(parent.path, "Other app", "Sample App.exe");
    await mkdir(path.dirname(shortcut), { recursive: true });
    await writeFile(shortcut, program);

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, option.length === 0 ? [] : [option], PackageSmokeTests.windowsEnvironment(parent.path));

    Assert.areEqual(1, result.exitCode);
    Assert.areEqual(`The Start menu entry "${shortcut}" starts "${program}", so the package check stopped before installing the app.\n`, result.output);
    Assert.isNull(runner.shortcut);
    Assert.areEqual(program, await readFile(shortcut, "utf8"));
  }

  @TestMethod
  public async updatesAWindowsAppThatNamesAFolderInPlaceAndLeavesAShortcutOfItsNameToAnotherProgramAsync(): Promise<void> {
    await using app = await InstalledAppFixture.createAsync({ installFolder: "Sample Makers" });
    await app.writeAppFileAsync("_build/package/electron-builder.json", JSON.stringify({ asarUnpack: [] }));
    await app.writeAppFileAsync("_build/package/electron/ffmpeg.dll", "library");
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    runner.installFolder = "Sample Makers";

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, [], PackageSmokeTests.windowsEnvironment(parent.path));

    Assert.areEqual(0, result.exitCode, result.output);
    Assert.isTrue(result.output.includes(Resources.formatOutputLine(Resources.formatShortcutUpdated(PackageSmokeTests.shortcutIn(parent.path)))), result.output);
    const shortcut = PackageSmokeTests.shortcutIn(parent.path);
    const earlier = path.join(path.dirname(shortcut), "Sample Makers", path.basename(shortcut));
    Assert.isTrue(result.output.includes(Resources.formatOutputLine(Resources.formatOtherShortcutsKept([shortcut, earlier]))), result.output);
    Assert.areEqual(1, runner.environments.filter(t => t["NOLDOVA_DESKTOP_SHORTCUT_HELD"] === shortcut).length);
    Assert.areEqual([shortcut, earlier].join(), runner.environments.filter(t => t["NOLDOVA_DESKTOP_SHORTCUT_TARGET"] === "\\\\offline.invalid\\apps\\Sample App.exe")
      .map(t => t["NOLDOVA_DESKTOP_SHORTCUT_CREATED"]).join());
    Assert.areEqual(String.empty, (await readdir(path.dirname(PackageSmokeTests.shortcutIn(parent.path)))).join());
  }

  @TestMethod
  public async refusesAnUninstallThatLeavesTheStartMenuShortcutAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    runner.uninstallKeepsShortcut = true;

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, [], PackageSmokeTests.windowsEnvironment(parent.path));

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.endsWith(Resources.formatOutputLine(`The Start menu still has ${PackageSmokeTests.shortcutIn(parent.path)} after the uninstall.`)), result.output);
  }

  @TestMethod
  public async refusesAnUpdateThatTakesTheEntryOfAnotherProgramAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    runner.updateTakesOthers = true;

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, [], PackageSmokeTests.windowsEnvironment(parent.path));

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.endsWith(Resources.formatOutputLine(Resources.formatOtherShortcutsTaken([PackageSmokeTests.shortcutIn(parent.path)]))), result.output);
  }

  @TestMethod
  public async reportsAPowerShellStatusThatFailsAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    runner.answer = name => name === "pwsh" ? new ProcessResult(1, String.empty, "The term 'sample-app' is not recognized.") : null;

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, [], PackageSmokeTests.windowsEnvironment(parent.path));

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.endsWith(Resources.formatOutputLine(Resources.formatSmokePowerShellFailed(SmokeRunnerFixture.SLUG, 1,
      "The term 'sample-app' is not recognized."))), result.output);
    Assert.areEqual("SIGKILL", runner.main?.signals.join("|"));
  }

  @TestMethod
  public async followsTheElevatedRuntimeForBothWindowsPackageChecksAsync(): Promise<void> {
    for (const options of [[], ["--running-app"]]) {
      await using app = await PackageSmokeTests.createAppAsync();
      await using parent = await PackageSmokeTests.createParentAsync();
      const runner = new SmokeRunnerFixture();
      runner.isElevated = true;
      runner.window = { title: `Administrator: ${SmokeRunnerFixture.PRODUCT_NAME}`, isVisible: true, isPainted: true };
      const result = await PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, options, PackageSmokeTests.windowsEnvironment(parent.path));

      Assert.areEqual(0, result.exitCode, result.output);
      Assert.areEqual(`${result.data}-elevated`, runner.data);
      Assert.isTrue(runner.captured.some(t => t.includes(" status ") && t.includes(`${result.data}-elevated`)), runner.captured.join("\n"));
      Assert.isFalse(runner.running.has(SmokeRunnerFixture.RUNTIME));
    }
  }

  @TestMethod
  public async endsTheElevatedRuntimeWhenStartupFailsBeforeItsIdIsReadAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    runner.isElevated = true;
    runner.runtimeEndsWithMain = false;
    runner.version = "0.0.1";
    const result = await PausedClockFixture.withoutPausesAsync(
      () => PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, [], PackageSmokeTests.windowsEnvironment(parent.path)), Resources.smokePollInterval);

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(runner.killed.includes(SmokeRunnerFixture.RUNTIME), result.output);
  }

  @TestMethod
  public async installsOverTheRunningAppAndEndsEveryProcessInItsFolderAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const installed = path.join(parent.path, "local", "Programs", SmokeRunnerFixture.SLUG);
    const runner = new SmokeRunnerFixture();

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, ["--running-app"], PackageSmokeTests.windowsEnvironment(parent.path));

    Assert.areEqual(0, result.exitCode, result.output);
    Assert.isTrue(result.output.endsWith([Resources.smokeRunningAppEnded, PackageSmokeTests.HELD_REFUSED, Resources.smokeOtherUserSkipped, Resources.smokeUninstalled].join(String.empty)), result.output);
    Assert.areEqual(2, runner.captured.filter(t => t === `${SmokeRunnerFixture.FILE_NAME}-1.2.3-windows-x64.exe /S`).length, runner.captured.join("\n"));
    Assert.areEqual(`${path.basename(process.execPath)} -e setTimeout(() => undefined, 600000)`, runner.started[1]);
    Assert.areEqual("SIGKILL", runner.main?.signals.join("|"));
    Assert.areEqual("SIGKILL", runner.held?.signals.join("|"));
    Assert.isFalse(runner.running.has(SmokeRunnerFixture.RUNTIME));
    Assert.isFalse(existsSync(installed));
  }

  @TestMethod
  public async reportsAnUninstallerThatRefusesTheHeldProgramTooSoonAndKeepsTheInstallAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const installed = path.join(parent.path, "local", "Programs", SmokeRunnerFixture.SLUG);
    const runner = new SmokeRunnerFixture();
    runner.heldUninstall = "2 4100";

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, ["--running-app"], PackageSmokeTests.windowsEnvironment(parent.path));

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.endsWith(Resources.smokeRunningAppEnded + Resources.formatOutputLine(Resources.formatHeldUninstallNotRefused(2, 4100))), result.output);
    Assert.areEqual(0, runner.captured.filter(t => t.startsWith(`Uninstall ${SmokeRunnerFixture.PRODUCT_NAME}.exe`)).length, runner.captured.join("\n"));
    Assert.isTrue(existsSync(path.join(installed, `${SmokeRunnerFixture.PRODUCT_NAME}.exe`)));
  }

  @TestMethod
  public async reportsAnInstallerThatRefusesTheRunningAppAndEndsWhatItStartedAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    runner.answer = name => name === `${SmokeRunnerFixture.FILE_NAME}-1.2.3-windows-x64.exe` && !Object.isNull(runner.main)
      ? new ProcessResult(2, String.empty, "Sample App cannot be closed.") : null;

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, ["--running-app"], PackageSmokeTests.windowsEnvironment(parent.path));

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeReinstallRefused(2, "Sample App cannot be closed."))), result.output);
    Assert.areEqual("SIGKILL", runner.main?.signals.join("|"));
    Assert.areEqual("SIGKILL", runner.held?.signals.join("|"));
    Assert.isFalse(runner.running.has(SmokeRunnerFixture.RUNTIME));
  }

  @TestMethod
  public async reportsEachProcessTheInstallerLeftRunningAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const held = path.join(parent.path, "local", "Programs", SmokeRunnerFixture.SLUG, "smoke-held", path.basename(process.execPath));
    const runner = new SmokeRunnerFixture();
    runner.reinstallEndsApp = false;

    const result = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, ["--running-app"],
      PackageSmokeTests.windowsEnvironment(parent.path)), Resources.smokePollInterval);

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeRunningAppLeft([
      Resources.formatSmokeLeftProcess(Resources.smokeMainProcessName, SmokeRunnerFixture.MAIN),
      Resources.formatSmokeLeftProcess(Resources.smokeRuntimeName, SmokeRunnerFixture.RUNTIME),
      Resources.formatSmokeLeftProcess(held, SmokeRunnerFixture.HELD)
    ]))), result.output);
    Assert.areEqual("SIGKILL", runner.main?.signals.join("|"));
    Assert.areEqual("SIGKILL", runner.held?.signals.join("|"));
  }

  @TestMethod
  public async reportsADiscoveryFileThatNamesNoProcessBeforeInstallingOverTheAppAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    runner.writesProcessId = false;

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, ["--running-app"], PackageSmokeTests.windowsEnvironment(parent.path));

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeDiscoveryNamesNoProcess(path.join(result.data, "discovery", "runtime.json")))),
      result.output);
    Assert.areEqual(1, runner.captured.filter(t => t === `${SmokeRunnerFixture.FILE_NAME}-1.2.3-windows-x64.exe /S`).length, runner.captured.join("\n"));
    Assert.areEqual("SIGKILL", runner.main?.signals.join("|"));
    Assert.areEqual("SIGKILL", runner.held?.signals.join("|"));
  }

  @TestMethod
  public async refusesToInstallOverTheRunningAppOffWindowsAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", runner, ["--running-app"]);

    Assert.areEqual(1, result.exitCode);
    Assert.areEqual(Resources.formatOutputLine(Resources.smokeRunningAppNotWindows), result.output);
    Assert.areEqual(0, runner.captured.length);
    Assert.areEqual(0, runner.started.length);
  }

  @TestMethod
  public async startsTheAppAsAnotherUserAndChecksTheInstallerRefusesAndLeavesItAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const program = path.join(parent.path, "local", "Programs", SmokeRunnerFixture.SLUG, `${SmokeRunnerFixture.PRODUCT_NAME}.exe`);
    const runner = PackageSmokeTests.createOtherUserRunner(true, true, true, false);

    const result = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, ["--running-app"],
      PackageSmokeTests.otherUserEnvironment(parent.path)), Resources.smokePollInterval);

    Assert.areEqual(0, result.exitCode, result.output);
    Assert.isTrue(result.output.endsWith([Resources.smokeRunningAppEnded, PackageSmokeTests.HELD_REFUSED, Resources.formatSmokeOtherUserRefused(PackageSmokeTests.OTHER_USER, 2),
      Resources.smokeUninstalled].join(String.empty)), result.output);
    const environment = runner.environments.find(t => !Object.isUndefined(t[Resources.smokeOtherProgramVariable]));
    Assert.areEqual(program, environment?.[Resources.smokeOtherProgramVariable]);
    Assert.areEqual(path.dirname(program), environment?.[Resources.smokeOtherFolderVariable]);
    Assert.areEqual("C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\Modules", environment?.["PSModulePath"]);
    Assert.isTrue(runner.captured.includes(`taskkill.exe /T /F /PID ${String(PackageSmokeTests.OTHER_APP)}`), runner.captured.join("\n"));
    Assert.isFalse(runner.running.has(PackageSmokeTests.OTHER_APP));
  }

  @TestMethod
  public async acceptsAnInstallerThatEndsAnotherUsersAppAndInstallsAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = PackageSmokeTests.createOtherUserRunner(true, true, false, false, true, PackageSmokeTests.DEBUG_ENABLED);

    const result = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, ["--running-app"],
      PackageSmokeTests.otherUserEnvironment(parent.path)), Resources.smokePollInterval);

    Assert.areEqual(0, result.exitCode, result.output);
    Assert.isTrue(result.output.endsWith([Resources.smokeRunningAppEnded, PackageSmokeTests.HELD_REFUSED, Resources.formatSmokeOtherUserClosed(PackageSmokeTests.OTHER_USER),
      Resources.smokeUninstalled].join(String.empty)), result.output);
    Assert.isFalse(runner.running.has(PackageSmokeTests.OTHER_APP));
  }

  @TestMethod
  public async createsTheOtherAccountOnAHostedRunnerStartsTheAppAsItAndRemovesItAfterwardsAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const accounts: string[] = [];
    const runner = PackageSmokeTests.withAccount(PackageSmokeTests.createOtherUserRunner(true, true, false, false, true, PackageSmokeTests.DEBUG_ENABLED), accounts);

    const result = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, ["--running-app", "--other-user"],
      PackageSmokeTests.hostedEnvironment(parent.path)), Resources.smokePollInterval);

    Assert.areEqual(0, result.exitCode, result.output);
    Assert.areEqual(JSON.stringify([`created ${PackageSmokeTests.ACCOUNT}`, `removed ${PackageSmokeTests.ACCOUNT}`]), JSON.stringify(accounts));
    Assert.isTrue(result.output.includes(Resources.formatSmokeOtherAccountCreated(PackageSmokeTests.OTHER_USER)), result.output);
    Assert.isTrue(result.output.endsWith([Resources.smokeRunningAppEnded, PackageSmokeTests.HELD_REFUSED, Resources.formatSmokeOtherUserClosed(PackageSmokeTests.OTHER_USER), Resources.smokeUninstalled,
      Resources.formatSmokeOtherAccountRemoved(PackageSmokeTests.OTHER_USER)].join(String.empty)), result.output);
    const started = runner.environments.find(t => !Object.isUndefined(t[Resources.smokeOtherProgramVariable]));
    Assert.areEqual(PackageSmokeTests.OTHER_USER, started?.[Resources.smokeOtherUserVariable]);
    Assert.areEqual(36, started?.[Resources.smokeOtherPasswordVariable]?.length);
    Assert.isFalse(result.output.includes(String(started?.[Resources.smokeOtherPasswordVariable])), result.output);
  }

  @TestMethod
  public async repeatsTheOtherUserPassAsManyTimesAsItIsToldAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const accounts: string[] = [];
    const runner = PackageSmokeTests.withAccount(PackageSmokeTests.createOtherUserRunner(true, true, false, false, true, PackageSmokeTests.DEBUG_ENABLED), accounts);
    const pass = Resources.formatSmokeOtherUserClosed(PackageSmokeTests.OTHER_USER) + Resources.smokeUninstalled;

    const result = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner,
      ["--running-app", "--other-user", "--passes", "3"], PackageSmokeTests.hostedEnvironment(parent.path)), Resources.smokePollInterval);

    Assert.areEqual(0, result.exitCode, result.output);
    Assert.isTrue(result.output.endsWith([Resources.smokeRunningAppEnded, PackageSmokeTests.HELD_REFUSED, pass, Resources.formatSmokeOtherUserPass(2, 3), pass, Resources.formatSmokeOtherUserPass(3, 3), pass,
      Resources.formatSmokeOtherAccountRemoved(PackageSmokeTests.OTHER_USER)].join(String.empty)), result.output);
    Assert.areEqual(3, runner.captured.filter(t => t.startsWith(`Uninstall ${SmokeRunnerFixture.PRODUCT_NAME}.exe`)).length, runner.captured.join("\n"));
    Assert.areEqual(2, accounts.length);
  }

  @TestMethod
  public async removesTheOtherAccountWhenThePassFailsAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const accounts: string[] = [];
    const runner = PackageSmokeTests.withAccount(PackageSmokeTests.createOtherUserRunner(true, true, true, false, false, PackageSmokeTests.DEBUG_ENABLED), accounts);

    const result = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, ["--running-app", "--other-user"],
      PackageSmokeTests.hostedEnvironment(parent.path)), Resources.smokePollInterval);

    Assert.areEqual(1, result.exitCode, result.output);
    Assert.areEqual(JSON.stringify([`created ${PackageSmokeTests.ACCOUNT}`, `removed ${PackageSmokeTests.ACCOUNT}`]), JSON.stringify(accounts));
    Assert.isTrue(result.output.endsWith(Resources.formatSmokeOtherAccountRemoved(PackageSmokeTests.OTHER_USER)
      + Resources.formatOutputLine(Resources.formatSmokeOtherUserNotClosed(PackageSmokeTests.OTHER_USER, 2))), result.output);
  }

  @TestMethod
  public async namesAnOtherAccountItCouldNotRemoveAfterAPassOrAFailureAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const refused = new ProcessResult(1, String.empty, "Access is denied.");
    const kept = Resources.formatOutputLine(Resources.formatSmokeOtherAccountNotRemoved(PackageSmokeTests.OTHER_USER, 1, "Access is denied."));
    const passing = PackageSmokeTests.withAccount(PackageSmokeTests.createOtherUserRunner(true, true, false, false, true, PackageSmokeTests.DEBUG_ENABLED), [],
      PackageSmokeTests.SUCCEEDED, refused);
    const failing = PackageSmokeTests.withAccount(PackageSmokeTests.createOtherUserRunner(true, true, true, false, false, PackageSmokeTests.DEBUG_ENABLED), [],
      PackageSmokeTests.SUCCEEDED, refused);

    const passed = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "win32", passing, ["--running-app", "--other-user"],
      PackageSmokeTests.hostedEnvironment(parent.path)), Resources.smokePollInterval);
    const failed = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "win32", failing, ["--running-app", "--other-user"],
      PackageSmokeTests.hostedEnvironment(parent.path)), Resources.smokePollInterval);

    Assert.areEqual(1, passed.exitCode, passed.output);
    Assert.isTrue(passed.output.endsWith(Resources.smokeUninstalled + kept), passed.output);
    Assert.areEqual(1, failed.exitCode, failed.output);
    Assert.isTrue(failed.output.endsWith(kept + Resources.formatOutputLine(Resources.formatSmokeOtherUserNotClosed(PackageSmokeTests.OTHER_USER, 2))), failed.output);
  }

  @TestMethod
  public async failsBeforeInstallingWhenTheOtherAccountCannotBeCreatedAndRemovesWhatWasMadeAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const accounts: string[] = [];
    const runner = PackageSmokeTests.withAccount(PackageSmokeTests.createOtherUserRunner(true, true, false, false, true, PackageSmokeTests.DEBUG_ENABLED), accounts,
      new ProcessResult(1, String.empty, "The password does not meet the password policy requirements."));

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, ["--running-app", "--other-user"], PackageSmokeTests.hostedEnvironment(parent.path));

    Assert.areEqual(1, result.exitCode, result.output);
    Assert.areEqual(JSON.stringify([`created ${PackageSmokeTests.ACCOUNT}`, `removed ${PackageSmokeTests.ACCOUNT}`]), JSON.stringify(accounts));
    Assert.isTrue(result.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeOtherAccountNotCreated(PackageSmokeTests.OTHER_USER, 1,
      "The password does not meet the password policy requirements."))), result.output);
    Assert.isFalse(runner.captured.some(t => t.startsWith(`${SmokeRunnerFixture.FILE_NAME}-1.2.3-windows-x64.exe`)), runner.captured.join("\n"));
  }

  @TestMethod
  public async namesBothFailuresWhenTheOtherAccountCanBeNeitherCreatedNorRemovedAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const accounts: string[] = [];
    const runner = PackageSmokeTests.withAccount(PackageSmokeTests.createOtherUserRunner(true, true, false, false, true, PackageSmokeTests.DEBUG_ENABLED), accounts,
      new ProcessResult(1, String.empty, "The account already exists."), new ProcessResult(2, String.empty, "Access is denied."));

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, ["--running-app", "--other-user"], PackageSmokeTests.hostedEnvironment(parent.path));

    Assert.areEqual(1, result.exitCode, result.output);
    Assert.areEqual(JSON.stringify([`created ${PackageSmokeTests.ACCOUNT}`, `removed ${PackageSmokeTests.ACCOUNT}`]), JSON.stringify(accounts));
    Assert.isTrue(result.output.endsWith(Resources.formatOutputLine(`${Resources.formatSmokeOtherAccountNotCreated(PackageSmokeTests.OTHER_USER, 1,
      "The account already exists.")}${Resources.lineSeparator}${Resources.formatSmokeOtherAccountNotRemoved(PackageSmokeTests.OTHER_USER, 2, "Access is denied.")}`)),
    result.output);
    Assert.isFalse(runner.captured.some(t => t.startsWith(`${SmokeRunnerFixture.FILE_NAME}-1.2.3-windows-x64.exe`)), runner.captured.join("\n"));
  }

  @TestMethod
  public async createsNoAccountAndStartsNoOtherUsersAppOffAHostedRunnerAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const accounts: string[] = [];
    const runner = PackageSmokeTests.withAccount(PackageSmokeTests.createOtherUserRunner(true, true, false, false, true, PackageSmokeTests.DEBUG_ENABLED), accounts);

    const result = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "win32", runner, ["--running-app", "--other-user"],
      { ...PackageSmokeTests.windowsEnvironment(parent.path), RUNNER_ENVIRONMENT: "self-hosted" }), Resources.smokePollInterval);

    Assert.areEqual(0, result.exitCode, result.output);
    Assert.areEqual(0, accounts.length);
    Assert.isTrue(result.output.includes(Resources.smokeOtherAccountNotHosted), result.output);
    Assert.isTrue(result.output.endsWith([Resources.smokeRunningAppEnded, PackageSmokeTests.HELD_REFUSED, Resources.smokeOtherUserSkipped, Resources.smokeUninstalled].join(String.empty)), result.output);
  }

  @TestMethod
  public async reportsAnotherUsersAppThatDoesNotStartEndsOrIsInstalledOverAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const user = PackageSmokeTests.OTHER_USER;
    const notStarted = PackageSmokeTests.createOtherUserRunner(false, false, true, false);
    const endedBefore = PackageSmokeTests.createOtherUserRunner(true, false, true, false);
    const installedOver = PackageSmokeTests.createOtherUserRunner(true, true, false, false);
    const endedAfter = PackageSmokeTests.createOtherUserRunner(true, true, true, true);
    const refusedWithDebug = PackageSmokeTests.createOtherUserRunner(true, true, true, false, false, PackageSmokeTests.DEBUG_ENABLED);
    const endedWithoutDebug = PackageSmokeTests.createOtherUserRunner(true, true, false, false, true);
    const unread = PackageSmokeTests.createOtherUserRunner(true, true, true, false, false, null);

    await PackageSmokeTests.checkOtherUserFailsAsync(app, parent.path, notStarted, Resources.formatSmokeOtherUserNotStarted(user, 1, "Access is denied."), false);
    await PackageSmokeTests.checkOtherUserFailsAsync(app, parent.path, endedBefore, Resources.formatSmokeOtherUserEnded(user, PackageSmokeTests.OTHER_APP,
      Resources.smokeMomentBeforeReinstall), true);
    await PackageSmokeTests.checkOtherUserFailsAsync(app, parent.path, installedOver, Resources.formatSmokeOtherUserReinstalled(user), true);
    await PackageSmokeTests.checkOtherUserFailsAsync(app, parent.path, endedAfter, Resources.formatSmokeOtherUserEnded(user, PackageSmokeTests.OTHER_APP,
      Resources.smokeMomentAfterReinstall), true);
    await PackageSmokeTests.checkOtherUserFailsAsync(app, parent.path, refusedWithDebug, Resources.formatSmokeOtherUserNotClosed(user, 2), true);
    await PackageSmokeTests.checkOtherUserFailsAsync(app, parent.path, endedWithoutDebug, Resources.formatSmokeOtherUserClosedWithoutDebug(user), true);
    await PackageSmokeTests.checkOtherUserFailsAsync(app, parent.path, unread, Resources.formatSmokeDebugPrivilegeUnread(1, "Access is denied."), false);
  }

  @TestMethod
  public async usesTheLoginKeychainOnlyForASignedMacPackageOfTheCurrentTargetAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const file = await app.writeAppFileAsync(`_build/package/${Resources.packageReportFile}`, String.empty);
    for (const signed of [true, false]) {
      await new PackageReport("macos-x64", signed, signed).writeAsync(file);
      const runner = new SmokeRunnerFixture();
      const result = await PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner, [], { GITHUB_ACTIONS: "true" });
      Assert.areEqual(0, result.exitCode, result.output);
      Assert.areEqual(1, runner.started.length);
      Assert.areEqual(!signed, runner.started.join("|").includes(" --use-mock-keychain"), runner.started.join("|"));
      const lines = result.output.split("\n").filter(t => t.includes("keychain"));
      Assert.areEqual(1, lines.length, result.output);
      Assert.areEqual(signed ? "Starting the app with the login keychain." : "Starting the app with Chromium's mock keychain.", lines[0]);
    }
  }

  @TestMethod
  public async refusesAMissingMacReportOnActionsBeforeLaunchingAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner, [], { GITHUB_ACTIONS: "true" });
    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.includes(Resources.formatReportMissing("macos-x64")), result.output);
    Assert.areEqual(0, runner.started.length);
  }

  @TestMethod
  public async refusesAMismatchedOrUnreadableMacReportBeforeLaunchingAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const file = await app.writeAppFileAsync(`_build/package/${Resources.packageReportFile}`, String.empty);
    await new PackageReport("macos-arm64", true, true).writeAsync(file);
    for (const contents of [await readFile(file, "utf8"), "{}", "{"]) {
      await writeFile(file, contents);
      const runner = new SmokeRunnerFixture();
      const result = await PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner, [], { GITHUB_ACTIONS: "true" });
      Assert.areEqual(1, result.exitCode);
      Assert.isTrue(result.output.includes(Resources.formatSmokeReportInvalid(file, "macos-x64")), result.output);
      Assert.areEqual(0, runner.started.length);
    }
  }

  @TestMethod
  public async marksThePackageReportStartedOnlyAfterARunThatPassesAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const report = await app.writeAppFileAsync(`_build/package/${Resources.packageReportFile}`, String.empty);
    await new PackageReport("macos-x64", false, false).writeAsync(report);

    const failed = await PackageSmokeTests.smokeAsync(app, parent.path, "darwin", PackageSmokeTests.createEndingRunner());
    const afterFailure = PackageReport.parse(JsonReader.parse(await readFile(report, "utf8")));
    const passed = await PackageSmokeTests.smokeAsync(app, parent.path, "darwin", new SmokeRunnerFixture());
    const afterPass = PackageReport.parse(JsonReader.parse(await readFile(report, "utf8")));

    Assert.areEqual(1, failed.exitCode, failed.output);
    Assert.isFalse(afterFailure?.isStarted ?? true);
    Assert.areEqual(0, passed.exitCode, passed.output);
    Assert.isTrue(afterPass?.isStarted ?? false);
  }

  @TestMethod
  public async checksAPackageAgainstTheContentsItIsGivenRatherThanTheAppsSourceAsync(): Promise<void> {
    await using app = await InstalledAppFixture.createAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const manifest = await readFile(path.join(app.path, "package.json"), "utf8");
    await app.writeAppFileAsync("package.json", manifest.replace("\"version\":\"1.2.3\"", "\"version\":\"0.9.0\""));
    const contents = new PackageContents("1.2.3", [], [new PackedModule("notes", null, [], null)], false);
    const outputs: string[] = [];
    const exitCodes: number[] = [];

    for (const modules of [[{ id: "notes", state: "Active", cause: null }], []]) {
      const runner = new SmokeRunnerFixture();
      runner.modules = modules;
      const output = new PassThrough();
      const chunks: string[] = [];
      output.on("data", (t: Buffer) => chunks.push(t.toString()));
      exitCodes.push(await new PackageSmoke(app.path, "darwin", "x64", runner, new RecordingTemporaryFolderFixture(parent.path), "/proc", {}, output, contents).runAsync([]));
      outputs.push(chunks.join(String.empty));
    }

    Assert.areEqual("0,1", exitCodes.join(), outputs.join("\n"));
    Assert.isTrue(outputs[1]?.includes(Resources.formatPackagedModuleMissing("notes")) === true, outputs[1]);
  }

  @TestMethod
  public async checksAPackageOfAnAppThatListsAModulePackageWithoutItsInstalledPackagesAsync(): Promise<void> {
    await using app = await InstalledAppFixture.createAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const manifest = path.join(app.path, "package.json");
    const root = JsonReader.parse(await readFile(manifest, "utf8"));
    await writeFile(manifest, JSON.stringify({
      ...root.toJson(),
      desktop: { ...root.readObject("desktop").toJson(), modules: [{ id: "browser", package: "@sample/browser" }] },
      dependencies: { "@sample/browser": "1.0.0" }
    }));
    await rm(path.join(app.path, "node_modules"), { recursive: true });
    const outputs: string[] = [];
    const exitCodes: number[] = [];

    for (const hasWebViews of [true, false]) {
      const runner = new SmokeRunnerFixture();
      runner.isCookieEncrypted = true;
      runner.modules = [{ id: "browser", state: "Active", cause: null }];
      const contents = new PackageContents("1.2.3", [], [new PackedModule("browser", null, [], null)], hasWebViews);
      const output = new PassThrough();
      const chunks: string[] = [];
      output.on("data", (t: Buffer) => chunks.push(t.toString()));
      exitCodes.push(await new PackageSmoke(app.path, "darwin", "x64", runner, new RecordingTemporaryFolderFixture(parent.path), "/proc", {}, output, contents).runAsync([]));
      Assert.areEqual(hasWebViews, runner.started.some(t => t.endsWith(" --use-mock-keychain")), runner.started.join("\n"));
      outputs.push(chunks.join(String.empty));
    }

    Assert.areEqual("0,1", exitCodes.join(), outputs.join("\n"));
    Assert.isTrue(outputs[0]?.includes(Resources.formatSmokeCookieEncryption(true)) === true, outputs[0]);
    Assert.isTrue(outputs[1]?.endsWith("although no module of the app declares web views, the only reason to turn it on.\n") === true, outputs[1]);
  }

  @TestMethod
  public async checksALastingPseudoTerminalOutlivesItsRuntimeWhenThePackageCarriesTheClockAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createLastingAppAsync(["clock"]);
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new LastingSmokeRunner();

    const result = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner), Resources.smokePollInterval);

    Assert.areEqual(0, result.exitCode, result.output);
    Assert.isTrue(result.output.includes(Resources.formatOutputLine(Resources.formatSmokeLastingHeld(LastingSmokeRunner.PROGRAM, LastingSmokeRunner.HOST,
      SmokeRunnerFixture.RUNTIME, LastingSmokeRunner.REPLACEMENT))), result.output);
    Assert.areEqual("run clock.startProgram \"lasting\"|run clock.attachProgram|run clock.stopProgram", runner.captured.filter(t => t.includes("clock.")).join("|"));
    Assert.areEqual(String(SmokeRunnerFixture.RUNTIME), runner.killed.join("|"));
    Assert.isTrue(result.output.includes(Resources.formatSmokeStatusReported(SmokeRunnerFixture.SLUG, Resources.smokeMomentBackgroundProgram, "1.2.3", path.join(result.folder, "background-data"))), result.output);
    Assert.areEqual("background runtime --data-dir", runner.captured.filter(t => t.startsWith("background ")).join("|"));
    Assert.areEqual("SIGKILL", runner.background.signals.join());
  }

  @TestMethod
  public async findsAFailedAddonFarBeforeTheEndOfTheBackgroundProgramsLogAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createLastingAppAsync(["clock"]);
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new LastingSmokeRunner();
    const failure = "AddonMissingException: The runtime has no build of its addon sample.node.";
    runner.backgroundLog = `${failure}\n${"An ordinary line.\n".repeat(Resources.smokeLogTailLength)}`;

    const result = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner), Resources.smokePollInterval);

    Assert.areEqual(1, result.exitCode, result.output);
    Assert.isTrue(result.output.includes(Resources.formatSmokeBackgroundAddonFailed(failure)), result.output);
  }

  @TestMethod
  public async failsWithTheBackgroundProgramsLogWhenItsRuntimeNeverAnswersAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createLastingAppAsync(["clock"]);
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new LastingSmokeRunner();
    runner.backgroundAnswers = false;
    runner.backgroundLog = "started and silent\n";

    const result = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner), Resources.smokePollInterval);

    Assert.areEqual(1, result.exitCode, result.output);
    Assert.isTrue(result.output.includes("its command line exited with 3:\nno runtime\n"), result.output);
    Assert.isTrue(result.output.includes("started and silent"), result.output);
    Assert.areEqual("SIGKILL", runner.background.signals.join());
  }

  @TestMethod
  public async failsWhenTheBackgroundProgramIsOfAnotherVersionAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createLastingAppAsync(["clock"]);
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new LastingSmokeRunner();
    runner.backgroundVersion = "1.2.2";

    const result = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner), Resources.smokePollInterval);

    Assert.areEqual(1, result.exitCode, result.output);
    Assert.isTrue(result.output.includes("1.2.2"), result.output);
  }

  @TestMethod
  public async givesUpOnAReplacementRuntimeAfterExactlyItsPollsHoweverFastThePausedClockRunsAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createLastingAppAsync(["clock"]);
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new LastingSmokeRunner();
    runner.replacementRuns = false;

    const result = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner), Resources.smokePollInterval);

    Assert.areEqual(1, result.exitCode, result.output);
    Assert.isTrue(result.output.includes(Resources.formatSmokeLastingNotReplaced(SmokeRunnerFixture.RUNTIME)), result.output);
    Assert.areEqual(Resources.smokeLastingPolls, runner.replacementChecks - 1, "The lasting check's polls, without the clean-up's one check that the replacement it reads from the discovery file has ended.");
  }

  @TestMethod
  public async runsNoLastingCheckForAPackageWithoutTheClockAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createLastingAppAsync([]);
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new LastingSmokeRunner();
    runner.modules = [];

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner);

    Assert.areEqual(0, result.exitCode, result.output);
    Assert.isFalse(runner.captured.some(t => t.includes("clock.")), runner.captured.join("\n"));
    Assert.areEqual(0, runner.killed.length);
  }

  @TestMethod
  public async reportsALastingPseudoTerminalTheNewRuntimeCannotReachAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createLastingAppAsync(["clock"]);
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new LastingSmokeRunner();
    runner.attachAnswer = JSON.stringify({ processId: LastingSmokeRunner.PROGRAM, replay: "ready", live: String.empty });

    const result = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner), Resources.smokePollInterval);

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.includes(Resources.formatSmokeLastingNotReached(LastingSmokeRunner.PROGRAM, LastingSmokeRunner.HOST, LastingSmokeRunner.HOST,
      runner.attachAnswer)), result.output);
  }

  @TestMethod
  public async smokesAMacOsCopyThroughALinkToItsCommandAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner);

    const bundle = path.join(result.folder, `${SmokeRunnerFixture.PRODUCT_NAME}.app`);
    const command = path.join(bundle, "Contents", "Resources", "bin", SmokeRunnerFixture.SLUG);
    const screenshot = path.join(app.path, "_build", "package", "smoke", "window-macos-x64.png");
    Assert.areEqual(0, result.exitCode, result.output);
    Assert.isTrue(runner.started.join("|").endsWith(" --use-mock-keychain"));
    Assert.areEqual([
      Resources.formatOutputLine(Resources.formatNativeArchitectureVerified(bundle, 2, "x64")),
      Resources.formatSmokeCookieEncryption(false),
      Resources.formatOutputLine(Resources.publisherNoneVerified),
      Resources.formatOutputLine(Resources.unpackedNoneVerified),
      Resources.formatOutputLine(Resources.engineLicensesVerified),
      Resources.formatOutputLine(Resources.formatPackagedOnce(0, 0)),
      Resources.formatSmokeNoRuntimeBeforeStart(SmokeRunnerFixture.SLUG),
      Resources.smokeMockKeychain,
      Resources.formatSmokeStatusReported(SmokeRunnerFixture.SLUG, Resources.smokeMomentAfterStart, "1.2.3", result.data),
      Resources.formatOutputLine(Resources.packagedModulesNone),
      Resources.formatOutputLine(Resources.formatWindowShown(SmokeRunnerFixture.PRODUCT_NAME)),
      Resources.formatOutputLine(Resources.smokeFingersHeard),
      Resources.formatOutputLine(Resources.smokeNotificationsRead),
      Resources.formatSmokeStatusReported(SmokeRunnerFixture.SLUG, Resources.smokeMomentLink, "1.2.3", result.data),
      Resources.formatSmokeScreenCaptured(screenshot),
      Resources.smokeMainQuit,
      Resources.smokeRuntimeStopped
    ].join(String.empty), PackageSmokeTests.withoutTimes(result.output));
    Assert.isTrue(runner.captured.includes(`ln -s ${command} ${path.join(result.folder, SmokeRunnerFixture.SLUG)}`), runner.captured.join("\n"));
    Assert.isTrue(runner.captured.includes(`screencapture -x ${screenshot}`), runner.captured.join("\n"));
    Assert.isTrue(existsSync(path.dirname(screenshot)));
    Assert.isTrue(runner.environments.some(t => t["ELECTRON_RUN_AS_NODE"] === "1"));
  }

  @TestMethod
  public async refusesAMacOsAppThatCannotHearTheTrackpadAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    const line = "The app doesn't hear when fingers leave the trackpad, so a swipe waits for its scroll to end: Error: no such file";
    runner.dataLog = `first\n${line}\nlast\n`;

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner);

    Assert.areEqual(1, result.exitCode, result.output);
    Assert.isTrue(result.output.includes(Resources.formatSmokeFingersNotHeard(line)), result.output);
    Assert.isFalse(result.output.includes(Resources.smokeFingersHeard));
  }

  @TestMethod
  public async refusesAMacOsAppThatCannotReadWhetherItsNotificationsAreBlockedAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    const line = "The app can't read whether the system blocks its notifications, so Settings says nothing about it: Error: no such file";
    runner.dataLog = `first\n${line}\nlast\n`;

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner);

    Assert.areEqual(1, result.exitCode, result.output);
    Assert.isTrue(result.output.includes(Resources.formatSmokeNotificationsNotRead(line)), result.output);
    Assert.isFalse(result.output.includes(Resources.smokeNotificationsRead));
  }

  @TestMethod
  public async keepsNoPictureOfAScreenItCannotCaptureAndNamesWhyInTheSummaryAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const summary = path.join(parent.path, "summary.md");
    const runner = new SmokeRunnerFixture();
    runner.answer = name => name === "screencapture" ? new ProcessResult(1, String.empty, "could not create image from display") : null;
    const failure = new Error("the folder is in use");
    const folders = new RecordingTemporaryFolderFixture(parent.path, null, failure);

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner, [], { GITHUB_STEP_SUMMARY: summary }, folders);

    const reason = Resources.formatSmokeScreenNotCaptured(1, "could not create image from display");
    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.includes(`${reason}${Resources.smokeMainQuit}`), result.output);
    Assert.areEqual(reason, await readFile(summary, "utf8"));
    Assert.isTrue(result.output.endsWith(Resources.formatSmokeCleanUpFailed([Resources.formatSmokeFolderNotRemoved(result.folder, failure)])), result.output);
  }

  @TestMethod
  public async writesNoSummaryOfAScreenItCannotCaptureOutsideGitHubAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    runner.answer = name => name === "screencapture" ? new ProcessResult(1, String.empty, "could not create image from display") : null;

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner);

    const reason = Resources.formatSmokeScreenNotCaptured(1, "could not create image from display");
    Assert.areEqual(0, result.exitCode, result.output);
    Assert.isTrue(result.output.includes(`${reason}${Resources.smokeMainQuit}`), result.output);
    Assert.isFalse(existsSync(path.join(app.path, "_build", "package", "smoke", "window-macos-x64.png")));
  }

  @TestMethod
  public async reportsALinkedCommandThatFailsAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    runner.answer = name => name === SmokeRunnerFixture.SLUG ? new ProcessResult(126, String.empty, "Permission denied") : null;

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner);

    const command = path.join(result.folder, `${SmokeRunnerFixture.PRODUCT_NAME}.app`, "Contents", "Resources", "bin", SmokeRunnerFixture.SLUG);
    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeLinkFailed(SmokeRunnerFixture.SLUG, command, 126, "Permission denied"))),
      result.output);
  }

  @TestMethod
  public async reportsADiscoveryFileThatNamesNoProcessAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    runner.writesProcessId = false;

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner);

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeDiscoveryNamesNoProcess(path.join(result.data, "discovery", "runtime.json")))),
      result.output);
    Assert.areEqual("SIGKILL", runner.main?.signals.join("|"));
    Assert.areEqual(0, runner.killed.length);
  }

  @TestMethod
  public async reportsAQuitThatDoesNotEndTheMainProcessCleanlyAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const busy = new SmokeRunnerFixture();
    busy.quitOutcome = "Busy";
    const running = new SmokeRunnerFixture();
    running.quitExitCode = null;
    const failed = new SmokeRunnerFixture();
    failed.quitExitCode = 2;

    const answered = await PackageSmokeTests.smokeAsync(app, parent.path, "darwin", busy);
    const stayed = await PackageSmokeTests.smokeAsync(app, parent.path, "darwin", running);
    const ended = await PackageSmokeTests.smokeAsync(app, parent.path, "darwin", failed);

    const tail = (folder: string): string => Resources.formatSmokeLogTail(path.join(folder, "main.log"), "main started");
    Assert.areEqual("1 1 1", [answered.exitCode, stayed.exitCode, ended.exitCode].join(" "));
    Assert.isTrue(answered.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeQuitOutcomeWrong(SmokeRunnerFixture.SLUG, 0, "{\"outcome\":\"Busy\"}"))),
      answered.output);
    Assert.isTrue(stayed.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeMainDidNotExit(SmokeRunnerFixture.SLUG, tail(stayed.folder)))), stayed.output);
    Assert.areEqual("SIGKILL", running.main?.signals.join("|"));
    Assert.isTrue(ended.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeMainQuitBadly("exited with code 2", tail(ended.folder)))), ended.output);
    Assert.areEqual(0, failed.main?.signals.length);
  }

  @TestMethod
  public async killsARuntimeThatOutlivesTheMainProcessAndReportsOneThatSurvivesAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const stopping = new SmokeRunnerFixture();
    stopping.runtimeEndsWithMain = false;
    const surviving = new SmokeRunnerFixture();
    surviving.runtimeEndsWithMain = false;
    surviving.killStopsRuntime = false;

    const stopped = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "darwin", stopping), Resources.smokePollInterval);
    const survived = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "darwin", surviving), Resources.smokePollInterval);

    const outlived = (folder: string): string => Resources.formatOutputLine(Resources.formatSmokeRuntimeOutlived(SmokeRunnerFixture.RUNTIME,
      Resources.formatSmokeLogTail(path.join(folder, "main.log"), "main started")));
    Assert.areEqual(1, stopped.exitCode);
    Assert.isTrue(stopped.output.endsWith(outlived(stopped.folder)), stopped.output);
    Assert.areEqual(String(SmokeRunnerFixture.RUNTIME), stopping.killed.join("|"));
    Assert.areEqual(1, survived.exitCode);
    Assert.isTrue(survived.output.endsWith(`${outlived(survived.folder)}${Resources.formatSmokeCleanUpFailed([Resources.formatSmokeRuntimeNotEnded(SmokeRunnerFixture.RUNTIME)])}`),
      survived.output);
    Assert.areEqual(String(SmokeRunnerFixture.RUNTIME), surviving.killed.join("|"));
    Assert.areEqual(Resources.smokeStopPolls + 2, stopping.checked.filter(t => t === SmokeRunnerFixture.RUNTIME).length,
      "A check after each of the stop wait's pauses and before the first, and the one that finds it ended once killed.");
    Assert.areEqual(Resources.smokeStopPolls + Resources.smokeKillPolls + 2, surviving.checked.filter(t => t === SmokeRunnerFixture.RUNTIME).length,
      "A check after each pause and before the first, both while it should stop and once the clean-up killed it.");
  }

  @TestMethod
  public async startsAnAppImageWithoutTheSandboxWhereTheNamespaceProbeFailsAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const refusal = Resources.formatUserNamespaceRefusal(PackageSmokeTests.RESTRICTION, "1");

    for (const [name, value, reason] of [["open", "0", null], ["restricted", "1", refusal]] as const) {
      const processes = await PackageSmokeTests.createRestrictionAsync(path.join(parent.path, name), value);
      const runner = PackageSmokeTests.createEndingRunner();
      runner.answer = command => command === "unshare" ? new ProcessResult(1, String.empty, "unshare: Operation not permitted") : null;

      const result = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", runner, [], {}, new RecordingTemporaryFolderFixture(parent.path), processes);

      const tail = Resources.formatSmokeLogTail(path.join(result.folder, "main.log"), "main started");
      Assert.areEqual(1, result.exitCode);
      Assert.areEqual([
        Resources.formatSmokeCookieEncryption(false),
        Resources.formatOutputLine(Resources.publisherNoneVerified),
        Resources.formatOutputLine(Resources.unpackedNoneVerified),
        Resources.formatOutputLine(Resources.engineLicensesVerified),
        Resources.formatOutputLine(Resources.formatPackagedOnce(0, 0)),
        Resources.formatSmokeNoRuntimeBeforeStart(SmokeRunnerFixture.SLUG),
        Resources.formatSmokeProbeFails(reason),
        Resources.formatSmokeStatusReported(SmokeRunnerFixture.SLUG, Resources.smokeMomentAfterStart, "1.2.3", result.data),
        Resources.formatOutputLine(Resources.packagedModulesNone),
        Resources.formatOutputLine(Resources.formatWindowMainEnded("exited with code 1", Resources.formatWindowUnreported(null), tail))
      ].join(String.empty), PackageSmokeTests.withoutTimes(result.output));
      Assert.areEqual(`${SmokeRunnerFixture.FILE_NAME}-1.2.3-linux-x64.AppImage --device-dir=${path.join(result.folder, "device")} --data-dir=${result.data}`,
        runner.started.join("|"));
      Assert.isTrue(runner.captured.includes("unshare -Ur true"), runner.captured.join("\n"));
      Assert.areEqual(0, runner.killed.length);
    }
  }

  @TestMethod
  public async saysWhyTheNamespaceProbeRunsAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const before = Resources.formatSmokeNoRuntimeBeforeStart(SmokeRunnerFixture.SLUG);

    for (const [name, value, reason] of [["open", "0", String.empty], ["restricted", "1", Resources.formatSmokeProbeRuns(`${PackageSmokeTests.RESTRICTION} is 1`)]] as const) {
      const processes = await PackageSmokeTests.createRestrictionAsync(path.join(parent.path, name), value);

      const result = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", PackageSmokeTests.createEndingRunner(), [], {}, new RecordingTemporaryFolderFixture(parent.path),
        processes);

      const after = Resources.formatSmokeStatusReported(SmokeRunnerFixture.SLUG, Resources.smokeMomentAfterStart, "1.2.3", result.data);
      Assert.areEqual(1, result.exitCode);
      Assert.isTrue(result.output.includes(`${before}${reason}${after}`), result.output);
    }
  }

  @TestMethod
  public async waitsForTheRenderersFilterWhereTheSandboxIsRequiredAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const processes = await PackageSmokeTests.createProcessesAsync(path.join(parent.path, "elf"), PackageSmokeTests.ELF);
    const runner = new AppImageCopyRunnerFixture();

    const result = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAppImageAsync(app, parent.path, runner, processes, true,
      Resources.smokeRequireSandboxOption), Resources.smokePollInterval);

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.includes(Resources.smokeRequireSandboxNotice), result.output);
    Assert.isTrue(result.output.endsWith(Resources.formatOutputLine(Resources.formatSandboxMustBeOn(SmokeRunnerFixture.MAIN, true, "renderer 0"))), result.output);
    Assert.areEqual("SIGKILL", runner.main?.signals.join("|"));
  }

  @TestMethod
  public async takesTheSandboxFromItsOptionWithoutTheProbeAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const before = Resources.formatSmokeNoRuntimeBeforeStart(SmokeRunnerFixture.SLUG);

    for (const [option, notice, isOff] of [
      ["--no-sandbox", Resources.smokeNoSandboxNotice, true],
      ["--require-sandbox", Resources.smokeRequireSandboxNotice, false],
      ["--require-fallback", Resources.smokeRequireFallbackNotice, false]
    ] as const) {
      const runner = PackageSmokeTests.createEndingRunner();

      const result = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", runner, [option]);

      Assert.areEqual(1, result.exitCode);
      Assert.isTrue(result.output.includes(`${before}${notice}${Resources.formatSmokeStatusReported(SmokeRunnerFixture.SLUG, Resources.smokeMomentAfterStart, "1.2.3",
        result.data)}`), result.output);
      Assert.areEqual(isOff, runner.started.join("|").endsWith(" --no-sandbox"));
      Assert.isFalse(runner.captured.some(t => t.startsWith("unshare")));
    }
  }

  @TestMethod
  public async smokesAnInstalledDebianPackageAndRemovesItAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const processes = await PackageSmokeTests.createProcessesAsync(path.join(parent.path, "elf"), PackageSmokeTests.ELF);
    const runner = new SmokeRunnerFixture();
    runner.debianFolder = path.join(parent.path, "opt", "Sample App").replaceAll("\\", "/");
    const program = `${runner.debianFolder}/${SmokeRunnerFixture.SLUG}`;
    const profile = "/etc/apparmor.d/sample-app";

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", runner, ["--deb", "--no-sandbox"], {}, new RecordingTemporaryFolderFixture(parent.path), processes);

    const file = path.join(app.path, "_build", "package", "out", "SampleApp-1.2.3-linux-x64.deb");
    Assert.areEqual(0, result.exitCode, result.output);
    Assert.areEqual([
      Resources.formatOutputLine(Resources.formatDebianFieldsChecked("Keeps samples", "MIT")),
      Resources.formatOutputLine(Resources.debianDependenciesInstalled),
      Resources.formatOutputLine([
        Resources.formatDebianSandboxHelperChecked(`${runner.debianFolder}/chrome-sandbox`, "0:755", true),
        Resources.formatDebianUpdateInstallerChecked(`${runner.debianFolder}/resources/linux-update-install`, "0:755"),
        Resources.formatDebianUpdatePolicyChecked("/usr/share/polkit-1/actions/com.example.sample.update.policy", `${runner.debianFolder}/resources/linux-update-install`),
        Resources.formatDebianProfileInstalled(profile),
        Resources.formatDebianPackageTypeChecked(`${runner.debianFolder}/resources/package-type`),
        Resources.formatDebianDesktopEntryChecked("/usr/share/applications/com.example.sample.desktop", false)
      ].join("\n")),
      Resources.formatSmokeCookieEncryption(false),
      Resources.formatOutputLine(Resources.publisherNoneVerified),
      Resources.formatOutputLine(Resources.unpackedNoneVerified),
      Resources.formatOutputLine(Resources.engineLicensesVerified),
      Resources.formatOutputLine(Resources.formatPackagedOnce(0, 0)),
      Resources.formatSmokeNoRuntimeBeforeStart(SmokeRunnerFixture.SLUG),
      Resources.smokeNoSandboxNotice,
      Resources.formatSmokeStatusReported(SmokeRunnerFixture.SLUG, Resources.smokeMomentAfterStart, "1.2.3", result.data),
      Resources.formatOutputLine(Resources.packagedModulesNone),
      Resources.formatOutputLine(Resources.formatWindowShown(SmokeRunnerFixture.PRODUCT_NAME)),
      Resources.formatOutputLine(Resources.formatSandboxOff("renderer 0")),
      Resources.formatSmokeStatusReported(SmokeRunnerFixture.SLUG, Resources.smokeMomentDebianCommand, "1.2.3", result.data),
      Resources.smokeMainQuit,
      Resources.smokeRuntimeStopped,
      Resources.formatOutputLine(Resources.formatDebianRemoved(SmokeRunnerFixture.SLUG, runner.debianFolder, profile))
    ].join(String.empty), PackageSmokeTests.withoutTimes(result.output));
    Assert.isTrue(result.output.includes(` s: ${program}\n`), result.output);
    Assert.areEqual(`${SmokeRunnerFixture.SLUG} --device-dir=${path.join(result.folder, "device")} --data-dir=${result.data} --no-sandbox`, runner.started.join("|"));
    Assert.isTrue(runner.captured.includes(`sudo --non-interactive apt-get -o DPkg::Lock::Timeout=60 install --yes ${file}`), runner.captured.join("\n"));
    Assert.areEqual(1, runner.captured.filter(t => t === "sudo --non-interactive apt-get -o DPkg::Lock::Timeout=60 remove --yes sample-app").length);
    Assert.isFalse(runner.captured.some(t => t.startsWith("unshare") || t.startsWith(`${SmokeRunnerFixture.FILE_NAME}-1.2.3-linux-x64.AppImage`)), runner.captured.join("\n"));
    Assert.isFalse(existsSync(runner.debianFolder));
    Assert.isFalse(existsSync(result.folder));
  }

  @TestMethod
  public async requiresTheSandboxOfADebianPackageAndRemovesItWhenTheSmokeFailsAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const removed = Resources.formatOutputLine(Resources.formatDebianRemoved(SmokeRunnerFixture.SLUG, `${parent.path.replaceAll("\\", "/")}/opt/Sample App`,
      "/etc/apparmor.d/sample-app"));

    for (const [smokeArguments, notice] of [[["--deb"], Resources.smokeDebianSandboxNotice], [["--deb", "--require-fallback"], Resources.smokeRequireFallbackNotice]] as const) {
      const runner = PackageSmokeTests.createEndingRunner();
      runner.debianFolder = path.join(parent.path, "opt", "Sample App").replaceAll("\\", "/");

      const result = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", runner, smokeArguments);

      Assert.areEqual(1, result.exitCode);
      Assert.isTrue(result.output.includes(`${Resources.formatSmokeNoRuntimeBeforeStart(SmokeRunnerFixture.SLUG)}${notice}`), result.output);
      Assert.isTrue(result.output.endsWith(removed), result.output);
      Assert.isFalse(runner.started.join("|").endsWith(" --no-sandbox"));
      Assert.isFalse(runner.captured.some(t => t.startsWith("unshare")));
      Assert.isFalse(existsSync(runner.debianFolder));
    }
  }

  @TestMethod
  public async refusesADebianCommandThatCannotAnswerWithNoDisplayAndRemovesThePackageAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const processes = await PackageSmokeTests.createProcessesAsync(path.join(parent.path, "elf"), PackageSmokeTests.ELF);
    const runner = new SmokeRunnerFixture();
    runner.debianFolder = path.join(parent.path, "opt", "Sample App").replaceAll("\\", "/");
    const refusal = new ProcessResult(5, String.empty, "Missing X server or $DISPLAY");
    const environments: NodeJS.ProcessEnv[] = [];
    runner.answer = (name, commandArguments, environment) => {
      if (name !== SmokeRunnerFixture.SLUG || commandArguments[0] !== "status")
        return null;
      environments.push(environment ?? {});
      return refusal;
    };

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", runner, ["--deb", "--no-sandbox"], { DISPLAY: ":0", WAYLAND_DISPLAY: "wayland-0", KEPT: "kept" },
      new RecordingTemporaryFolderFixture(parent.path), processes);

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.includes(Resources.formatSmokeWindowlessCommandFailed(SmokeRunnerFixture.SLUG, Resources.smokeMomentDebianCommand, 5, refusal.text)), result.output);
    Assert.areEqual(1, environments.length);
    Assert.isUndefined(environments[0]?.["DISPLAY"]);
    Assert.isUndefined(environments[0]?.["WAYLAND_DISPLAY"]);
    Assert.areEqual("kept", environments[0]?.["KEPT"]);
    Assert.isTrue(runner.environments.some(t => t["DISPLAY"] === ":0"), "the other commands keep the display");
    Assert.isFalse(existsSync(runner.debianFolder));
  }

  @TestMethod
  public async removesADebianPackageWhoseInstallFailsAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = PackageSmokeTests.createEndingRunner();
    runner.debianFolder = path.join(parent.path, "opt", "Sample App").replaceAll("\\", "/");
    runner.answer = (name, commandArguments) => name === "sudo" && commandArguments.includes("install") ? new ProcessResult(100, String.empty, "dpkg: error processing package") : null;

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", runner, ["--deb"]);

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.includes("dpkg: error processing package"), result.output);
    Assert.areEqual(1, runner.captured.filter(t => t === `sudo --non-interactive apt-get -o DPkg::Lock::Timeout=60 remove --yes ${SmokeRunnerFixture.SLUG}`).length,
      runner.captured.join("\n"));
  }

  @TestMethod
  public async reportsADebianPackageItCannotRemoveAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = PackageSmokeTests.createEndingRunner();
    runner.debianFolder = path.join(parent.path, "opt", "Sample App").replaceAll("\\", "/");
    runner.answer = (name, commandArguments) => name === "sudo" && commandArguments.includes("remove") ? new ProcessResult(100, String.empty, "locked") : null;

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", runner, ["--deb"]);

    const error = new BuildException(Resources.formatProcessFailed("sudo", ["--non-interactive", "apt-get", ...Resources.aptGetRemoveArguments, SmokeRunnerFixture.SLUG], 100, "locked"));
    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.endsWith(Resources.formatSmokeCleanUpFailed([Resources.formatSmokeSystemInstallNotRemoved(SmokeRunnerFixture.SLUG, error)])), result.output);
    Assert.isFalse(existsSync(result.folder));
  }

  @TestMethod
  public async refusesToInstallAMacInstallerPackageForAnAppThatNamesNoFolderOrOffMacOsAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();

    for (const platform of ["darwin", "linux"]) {
      const runner = new SmokeRunnerFixture();

      const result = await PackageSmokeTests.smokeAsync(app, parent.path, platform, runner, ["--pkg"]);

      Assert.areEqual(1, result.exitCode, platform);
      Assert.areEqual(Resources.formatOutputLine(Resources.smokeMacInstallerNotFoldered), result.output, platform);
      Assert.areEqual(0, runner.captured.length, platform);
    }
  }

  @TestMethod
  public async installsTheInstallerPackageOfAnAppThatNamesAFolderAndRemovesWhatItPlacedWhenTheInstallerFailsAsync(): Promise<void> {
    await using app = await InstalledAppFixture.createAsync({ installFolder: "Sample Makers" });
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    runner.answer = (name, commandArguments) => name === "sudo" && commandArguments.includes("installer") ? new ProcessResult(1, String.empty, "installer: refused") : null;

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner, ["--pkg"]);

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.includes("installer: refused"), result.output);
    Assert.areEqual(["sudo --non-interactive mkdir -p /Applications/Sample Makers/Smoke Neighbour.app",
      `sudo --non-interactive installer -pkg ${path.join(app.path, "_build", "package", "out", "SampleApp-1.2.3-macos-x64.pkg")} -target /`,
      "sudo --non-interactive rm -rf /Applications/Sample Makers/Sample App.app /Applications/Sample Makers/Smoke Neighbour.app",
      "sudo --non-interactive pkgutil --forget com.example.sample"].join("\n"),
    runner.captured.filter(t => t.startsWith("sudo")).join("\n"));
  }

  @TestMethod
  public async checksTheNeighbourAfterAnInstallAndRemovesBothWhenTheSmokeFailsAsync(): Promise<void> {
    await using app = await InstalledAppFixture.createAsync({ installFolder: "Sample Makers" });
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner, ["--pkg"]);

    const helper = path.join("/Applications/Sample Makers/Sample App.app", "Contents", "Resources", "app.asar.unpacked", "node_modules",
      "@noldova", "desktop.runtime", "native", "darwin-x64", "terminal-start");
    Assert.areEqual(1, result.exitCode, result.output);
    Assert.isTrue(result.output.includes(Resources.formatTerminalStartInvalid(helper, "x64")), result.output);
    Assert.areEqual(["test -e /Applications/Sample Makers/Smoke Neighbour.app",
      "sudo --non-interactive rm -rf /Applications/Sample Makers/Sample App.app /Applications/Sample Makers/Smoke Neighbour.app",
      "sudo --non-interactive pkgutil --forget com.example.sample"].join("\n"),
      runner.captured.filter(t => t.startsWith("sudo") || t.startsWith("test -e")).slice(-3).join("\n"));
  }

  @TestMethod
  public async refusesToSmokeADebianPackageOffLinuxAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner, ["--deb"]);

    Assert.areEqual(1, result.exitCode);
    Assert.areEqual(Resources.formatOutputLine(Resources.smokeDebianNotLinux), result.output);
    Assert.areEqual(0, runner.captured.length);
    Assert.areEqual(String.empty, result.folder);
  }

  @TestMethod
  public async refusesCookieEncryptionThatDoesNotMatchTheWebViewsOrAProgramWithoutFusesAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const encrypted = new SmokeRunnerFixture();
    encrypted.isCookieEncrypted = true;
    const unwired = new SmokeRunnerFixture();
    unwired.hasFuseWire = false;

    const first = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", encrypted);
    const second = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", unwired);

    const program = (folder: string): string => path.join(folder, "squashfs-root", SmokeRunnerFixture.SLUG);
    Assert.areEqual(1, first.exitCode);
    Assert.isTrue(first.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeCookiesEncrypted(program(first.folder)))), first.output);
    Assert.areEqual(1, second.exitCode);
    Assert.isTrue(second.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeNoFuseWire(program(second.folder), 1))), second.output);
    Assert.areEqual(0, encrypted.started.length + unwired.started.length);
  }

  @TestMethod
  public async refusesAFuseWireOfAnotherVersionOrWithoutTheCookieFuseSetOnOrOffAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();

    for (const wire of [[2, 2, 0x31, 0x30], [1, 1, 0x31, 0x30], [1], [1, 2, 0x31, 0x32]]) {
      const runner = new FuseWireRunner(wire);

      const result = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", runner);

      const program = path.join(result.folder, "squashfs-root", SmokeRunnerFixture.SLUG);
      Assert.areEqual(1, result.exitCode, wire.join(","));
      Assert.areEqual(Resources.formatOutputLine(Resources.formatSmokeNoFuseWire(program, Resources.cookieEncryptionFuse)), PackageSmokeTests.withoutTimes(result.output));
      Assert.areEqual(0, runner.started.length);
    }
  }

  @TestMethod
  public async encryptsCookiesForAModuleThatDeclaresWebViewsAndRefusesAProgramThatDoesNotAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    await PackageSmokeTests.addWebViewModuleAsync(app);
    const encrypted = new SmokeRunnerFixture();
    encrypted.isCookieEncrypted = true;
    const unencrypted = new SmokeRunnerFixture();

    const kept = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", encrypted, [Resources.chromiumNoSandboxOption]);
    const refused = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", unencrypted, [Resources.chromiumNoSandboxOption]);

    const program = path.join(refused.folder, "squashfs-root", SmokeRunnerFixture.SLUG);
    Assert.isTrue(PackageSmokeTests.withoutTimes(kept.output).startsWith(`${Resources.formatSmokeCookieEncryption(true)}${Resources.formatOutputLine(Resources.publisherNoneVerified)}`), kept.output);
    Assert.areEqual(1, refused.exitCode);
    Assert.areEqual(Resources.formatOutputLine(Resources.formatSmokeCookiesUnencrypted(program)), PackageSmokeTests.withoutTimes(refused.output));
    Assert.areEqual(0, unencrypted.started.length);
  }

  @TestMethod
  public async reportsADiscoveryFileItCannotReadWhileCleaningUpAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    runner.isCookieEncrypted = true;
    runner.discoveryIsFolder = true;
    const folders = new RecordingTemporaryFolderFixture(parent.path);

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", runner, [], {}, folders);

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.includes(`Cleaning up failed:\nThe runtime's discovery file in ${result.folder} could not be read: Error: EISDIR`), result.output);
    Assert.areEqual(1, folders.removed.length);
  }

  @TestMethod
  public async reportsARuntimeItCannotCheckWhileCleaningUpAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = PackageSmokeTests.createEndingRunner();
    const failure = new Error("the process table is unreadable");
    runner.runningFailure = failure;

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", runner, [Resources.chromiumNoSandboxOption]);

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.endsWith(Resources.formatSmokeCleanUpFailed([Resources.formatSmokeRuntimeEndFailed(SmokeRunnerFixture.RUNTIME, failure)])), result.output);
  }

  @TestMethod
  public async refusesAStatusThatIsNotNoRuntimeBeforeTheStartAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    runner.answer = (_, commandArguments) => commandArguments.includes("status") ? new ProcessResult(0, "already running", String.empty) : null;

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", runner);

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeStatusNotNoRuntime(SmokeRunnerFixture.SLUG, Resources.smokeMomentBeforeStart, 0,
      "already running"))), result.output);
    Assert.areEqual(0, runner.started.length);
  }

  @TestMethod
  public async reportsAMainProcessThatEndsBeforeItsRuntimeAnswersAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    runner.startsRuntime = false;
    runner.mainExitCode = 1;

    const result = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", runner, [Resources.chromiumNoSandboxOption]);

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeMainEndedBeforeRuntime("exited with code 1",
      Resources.formatSmokeLogTail(path.join(result.folder, "main.log"), "main started")))), result.output);
  }

  @TestMethod
  public async reportsARuntimeThatNeverAnswersAndEndsTheMainProcessAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    runner.startsRuntime = false;

    const result = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "linux", runner, [Resources.chromiumNoSandboxOption]),
      Resources.smokePollInterval);

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeRuntimeNoAnswer(SmokeRunnerFixture.SLUG, 3, "No runtime is running.",
      Resources.formatSmokeLogTail(path.join(result.folder, "main.log"), "main started")))), result.output);
    Assert.areEqual("SIGKILL", runner.main?.signals.join("|"));
    Assert.areEqual(0, runner.killed.length);
    Assert.areEqual(Resources.smokeStartPolls + 1, runner.captured.filter(t => t.split(" ").includes("status")).length - 1,
      "The runtime wait's status queries, one before its first pause and one after each, without the one before the start.");
  }

  @TestMethod
  public async refusesAStatusWithoutAVersionOrWithAnotherAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const unversioned = new SmokeRunnerFixture();
    unversioned.version = null;
    const other = new SmokeRunnerFixture();
    other.version = "9.9.9";

    const incomplete = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", unversioned, [Resources.chromiumNoSandboxOption]);
    const mismatched = await PackageSmokeTests.smokeAsync(app, parent.path, "linux", other, [Resources.chromiumNoSandboxOption]);

    const answer = JSON.stringify({ dataDirectory: incomplete.data, modules: [], window: unversioned.window });
    Assert.areEqual(1, incomplete.exitCode);
    Assert.isTrue(incomplete.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeStatusIncomplete(SmokeRunnerFixture.SLUG, answer))), incomplete.output);
    Assert.areEqual(1, mismatched.exitCode);
    Assert.isTrue(mismatched.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeStatusMismatch(SmokeRunnerFixture.SLUG, "9.9.9", mismatched.data, "1.2.3",
      mismatched.data))), mismatched.output);
  }

  @TestMethod
  public async waitsForAWindowThatPaintsAfterTheFirstLookAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const runner = new SmokeRunnerFixture();
    const shown = runner.window;
    runner.window = { title: SmokeRunnerFixture.PRODUCT_NAME, isVisible: true, isPainted: false };
    let statuses = 0;
    runner.answer = (_, commandArguments) => {
      if (commandArguments.includes("status"))
        statuses += 1;
      if (statuses === 4)
        runner.window = shown;
      return null;
    };

    const result = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "darwin", runner), Resources.smokePollInterval);

    Assert.areEqual(0, result.exitCode, result.output);
    Assert.isTrue(result.output.includes(Resources.formatSmokeStatusReported(SmokeRunnerFixture.SLUG, Resources.smokeMomentAfterStart, "1.2.3", result.data)
      + Resources.formatOutputLine(Resources.packagedModulesNone) + Resources.formatOutputLine(Resources.formatWindowShown(SmokeRunnerFixture.PRODUCT_NAME))), result.output);
    Assert.isTrue(statuses > 4, String(statuses));
  }

  @TestMethod
  public async smokesAnAppImageWhoseRuntimeRunsFromItsOwnExtractionAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const processes = await PackageSmokeTests.createProcessesAsync(path.join(parent.path, "elf"), PackageSmokeTests.ELF);
    const runner = new AppImageCopyRunnerFixture();

    const result = await PackageSmokeTests.smokeAppImageAsync(app, parent.path, runner, processes, true);

    Assert.areEqual(0, result.exitCode, result.output);
    Assert.areEqual([
      Resources.formatSmokeCookieEncryption(false),
      Resources.formatOutputLine(Resources.publisherNoneVerified),
      Resources.formatOutputLine(Resources.unpackedNoneVerified),
      Resources.formatOutputLine(Resources.engineLicensesVerified),
      Resources.formatOutputLine(Resources.formatPackagedOnce(0, 0)),
      Resources.formatSmokeNoRuntimeBeforeStart(SmokeRunnerFixture.SLUG),
      Resources.smokeNoSandboxNotice,
      Resources.formatSmokeStatusReported(SmokeRunnerFixture.SLUG, Resources.smokeMomentAfterStart, "1.2.3", result.data),
      Resources.formatOutputLine(Resources.packagedModulesNone),
      Resources.formatOutputLine(Resources.formatWindowShown(SmokeRunnerFixture.PRODUCT_NAME)),
      Resources.formatOutputLine(Resources.formatSandboxOff("renderer 0")),
      Resources.formatSmokeStatusReported(SmokeRunnerFixture.SLUG, Resources.smokeMomentAppImageCommandLine, "1.2.3", result.data),
      Resources.formatSmokeExtraction(path.join(result.folder, "extraction"), AppImageCopyRunnerFixture.EXTRACTED_BYTES),
      Resources.formatSmokeStatusReported(SmokeRunnerFixture.SLUG, Resources.smokeMomentReplaced, "1.2.3", result.data),
      Resources.smokeMainQuit,
      Resources.smokeRuntimeStopped,
      Resources.formatSmokeCopyEnded(Resources.smokeMomentStopped)
    ].join(String.empty), PackageSmokeTests.withoutTimes(result.output));
    Assert.areEqual("package", await readFile(path.join(app.path, PackageSmokeTests.APP_IMAGE), "utf8"));
    Assert.isFalse(existsSync(path.join(app.path, `${PackageSmokeTests.APP_IMAGE}.replacement`)));
    Assert.isTrue(runner.captured.includes(`${SmokeRunnerFixture.FILE_NAME}-1.2.3-linux-x64.AppImage --command-line status --json --device-dir ${path.join(result.folder, "device")} --data-dir ${result.data}`),
      runner.captured.join("\n"));
    Assert.isFalse(existsSync(result.folder));
  }

  @TestMethod
  public async refusesAProgramItCannotReadOrAStatusThatFailsOnceTheAppImageIsReplacedAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const script = await PackageSmokeTests.createProcessesAsync(path.join(parent.path, "script"), Buffer.from("#!/bin/sh\n"));
    const elf = await PackageSmokeTests.createProcessesAsync(path.join(parent.path, "elf"), PackageSmokeTests.ELF);
    const reading = new AppImageCopyRunnerFixture();
    const failing = new AppImageCopyRunnerFixture();
    let statuses = 0;
    failing.answer = (_, commandArguments) => {
      if (commandArguments.includes("status"))
        statuses += 1;
      return commandArguments.includes("status") && statuses === 5 ? new ProcessResult(1, String.empty, "The runtime is gone.") : null;
    };

    const unreadable = await PackageSmokeTests.smokeAppImageAsync(app, parent.path, reading, script, true);
    const failed = await PackageSmokeTests.smokeAppImageAsync(app, parent.path, failing, elf, true);

    const program = await readlink(path.join(script, String(SmokeRunnerFixture.RUNTIME), "exe"));
    Assert.areEqual(1, unreadable.exitCode);
    Assert.isTrue(unreadable.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeProgramUnreadable(program))), unreadable.output);
    Assert.areEqual("SIGKILL", reading.main?.signals.join("|"));
    Assert.areEqual(1, failed.exitCode);
    Assert.isTrue(failed.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeStatusAfterReplace(SmokeRunnerFixture.SLUG, 1, "The runtime is gone."))),
      failed.output);
    Assert.areEqual("SIGKILL", failing.main?.signals.join("|"));
  }

  @TestMethod
  public async refusesExtractionRecordsThatDoNotNameOneExtractionThatIsThereAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const processes = await PackageSmokeTests.createProcessesAsync(path.join(parent.path, "elf"), PackageSmokeTests.ELF);

    for (const [records, count] of [[[], 0], [["missing"], 1], [["text"], 1], [["extraction", "extraction"], 2]] as const) {
      const runner = new AppImageCopyRunnerFixture();
      runner.records = records;

      const result = await PackageSmokeTests.smokeAppImageAsync(app, parent.path, runner, processes, true);

      Assert.areEqual(1, result.exitCode);
      Assert.isTrue(result.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeExtractionRecords(path.join(result.data, "logs"), count))), result.output);
      Assert.isFalse(result.output.includes(Resources.formatSmokeStatusReported(SmokeRunnerFixture.SLUG, Resources.smokeMomentReplaced, "1.2.3", result.data)),
        result.output);
    }
  }

  @TestMethod
  public async refusesCopyRecordsBesideAMountedCopyAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const processes = await PackageSmokeTests.createProcessesAsync(path.join(parent.path, "elf"), PackageSmokeTests.ELF);
    const runner = new AppImageCopyRunnerFixture();
    runner.records = ["text", "folder"];

    const result = await PackageSmokeTests.smokeAppImageAsync(app, parent.path, runner, processes, false);

    const records = result.output.split(Resources.formatSmokeMountedCopyRecords(path.join(result.data, "logs"), 2, []));
    Assert.areEqual(1, result.exitCode);
    Assert.areEqual(2, records.length, result.output);
    Assert.isTrue(records[1]?.includes(AppImageCopyRunnerFixture.RECORD_TEXT) ?? false, result.output);
    Assert.isTrue(records[1]?.includes("EISDIR") ?? false, result.output);
  }

  @TestMethod
  public async reportsACopyOfTheAppImageThatOutlivesItsRuntimeAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const processes = await PackageSmokeTests.createProcessesAsync(path.join(parent.path, "elf"), PackageSmokeTests.ELF);
    const runner = new AppImageCopyRunnerFixture();
    runner.removesCopy = false;

    const result = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAppImageAsync(app, parent.path, runner, processes, true),
      Resources.smokePollInterval);

    const record = AppImageCopyRunnerFixture.formatRecord(path.join(result.data, "logs"), 0);
    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.endsWith(`${Resources.smokeRuntimeStopped}${Resources.formatOutputLine(Resources.formatSmokeCopyLingered(Resources.smokeMomentStopped,
      [record, path.join(result.folder, "extraction")], String.empty))}`), result.output);
  }

  @TestMethod
  public async looksForTheRuntimesMountWithoutCopyRecordsAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const processes = await PackageSmokeTests.createProcessesAsync(path.join(parent.path, "elf"), PackageSmokeTests.ELF);
    const runner = new AppImageCopyRunnerFixture();
    runner.records = [];
    const folders = new RecordingTemporaryFolderFixture(parent.path);

    const error = await Assert.throwsAsync(() => PackageSmokeTests.smokeAsync(app, parent.path, "linux", runner, [Resources.chromiumNoSandboxOption], {}, folders, processes), Error);

    Assert.isFalse(error instanceof BuildException, error.message);
    Assert.isTrue(error.message.includes(path.join(processes, String(SmokeRunnerFixture.RUNTIME), "fd", "0")), error.message);
    Assert.areEqual("SIGKILL", runner.main?.signals.join("|"));
    Assert.areEqual(JSON.stringify(folders.created), JSON.stringify(folders.removed));
  }

  @TestMethod
  public async reportsALauncherThatNeverConnectsToTheRuntimeAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const processes = await PackageSmokeTests.createProcessesAsync(path.join(parent.path, "elf"), PackageSmokeTests.ELF);
    const ending = new AppImageCopyRunnerFixture();
    ending.keepsStartLog = true;
    ending.mainExitCode = 1;
    const keeping = new AppImageCopyRunnerFixture();
    keeping.keepsStartLog = true;

    const ended = await PackageSmokeTests.smokeAppImageAsync(app, parent.path, ending, processes, false);
    const [kept, wasWaitingBeforeTheLimit] = await PackageSmokeTests.smokeUntilTheLaunchLimitAsync(app, parent.path, keeping, processes);

    const tail = (folder: string): string => Resources.formatSmokeLogTail(path.join(folder, "main.log"), "main started");
    Assert.areEqual(1, ended.exitCode);
    Assert.isTrue(ended.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeMainEndedBeforeLauncher("exited with code 1", tail(ended.folder)))), ended.output);
    Assert.isTrue(wasWaitingBeforeTheLimit);
    Assert.areEqual(1, kept.exitCode);
    Assert.isTrue(kept.output.endsWith(Resources.formatOutputLine(Resources.formatSmokeLauncherKeptStartLog(path.join(kept.data, "logs"), tail(kept.folder)))),
      kept.output);
    Assert.areEqual("SIGKILL", keeping.main?.signals.join("|"));
  }

  @TestMethod
  public async waitsForALauncherThatRemovesItsStartLogOnlyOnceTheWaitBeganAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const processes = await PackageSmokeTests.createProcessesAsync(path.join(parent.path, "elf"), PackageSmokeTests.ELF);
    const runner = new AppImageCopyRunnerFixture();
    runner.removesStartLog = true;

    const result = await PackageSmokeTests.smokeAppImageAsync(app, parent.path, runner, processes, true);

    Assert.areEqual(0, result.exitCode, result.output);
    Assert.isTrue(PackageSmokeTests.withoutTimes(result.output).includes(Resources.formatSmokeExtraction(path.join(result.folder, "extraction"),
      AppImageCopyRunnerFixture.EXTRACTED_BYTES)), result.output);
    Assert.isFalse(existsSync(path.join(result.data, "logs", "start-00000000-0000-0000-0000-000000000000.log")));
  }

  @TestMethod
  public async watchesTheStartLogItselfNotItsFolderWhoseWatchMayMissARemovalAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const processes = await PackageSmokeTests.createProcessesAsync(path.join(parent.path, "elf"), PackageSmokeTests.ELF);
    const runner = new AppImageCopyRunnerFixture();
    runner.removesStartLog = true;
    using watches = new WatchPathsFixture();

    const result = await PackageSmokeTests.smokeAppImageAsync(app, parent.path, runner, processes, true);

    Assert.areEqual(0, result.exitCode, result.output);
    Assert.areEqual(JSON.stringify([path.join(result.data, "logs", "start-00000000-0000-0000-0000-000000000000.log")]), JSON.stringify(watches.paths));
  }

  @TestMethod
  public async seesTheStartLogsRemovalThatItsWatchNeverReportsAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const processes = await PackageSmokeTests.createProcessesAsync(path.join(parent.path, "elf"), PackageSmokeTests.ELF);
    const runner = new AppImageCopyRunnerFixture();
    runner.removesStartLog = true;
    using watches = new WatchPathsFixture();
    watches.dropsEvents = true;

    const result = await PackageSmokeTests.smokeAppImageAsync(app, parent.path, runner, processes, true);

    Assert.areEqual(0, result.exitCode, result.output);
    Assert.areEqual(1, watches.paths.length);
    Assert.isFalse(existsSync(path.join(result.data, "logs", "start-00000000-0000-0000-0000-000000000000.log")));
  }

  @TestMethod
  public async goesOnWhenTheStartLogIsRemovedJustBeforeItsWatchStartsAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const processes = await PackageSmokeTests.createProcessesAsync(path.join(parent.path, "elf"), PackageSmokeTests.ELF);
    const runner = new AppImageCopyRunnerFixture();
    runner.keepsStartLog = true;
    using watches = new WatchPathsFixture();
    watches.onWatch = target => rmSync(target);

    const result = await PackageSmokeTests.smokeAppImageAsync(app, parent.path, runner, processes, true);

    Assert.areEqual(0, result.exitCode, result.output);
    Assert.areEqual(1, watches.paths.length);
  }

  @TestMethod
  public async reportsAStartLogItCannotWatchAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const processes = await PackageSmokeTests.createProcessesAsync(path.join(parent.path, "elf"), PackageSmokeTests.ELF);
    const runner = new AppImageCopyRunnerFixture();
    runner.keepsStartLog = true;
    using watches = new WatchPathsFixture();
    watches.onWatch = () => {
      throw Object.assign(new Error("EMFILE: too many open files"), { code: "EMFILE" });
    };

    const result = await PackageSmokeTests.smokeAppImageAsync(app, parent.path, runner, processes, false);

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.includes(Resources.formatSmokeLogsUnwatchable(path.join(result.data, "logs"))), result.output);
    Assert.areEqual("SIGKILL", runner.main?.signals.join("|"));
  }

  @TestMethod
  public async goesOnWhenTheLauncherRemovesItsStartLogJustBeforeTheMainProcessExitsAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const processes = await PackageSmokeTests.createProcessesAsync(path.join(parent.path, "elf"), PackageSmokeTests.ELF);
    const runner = new AppImageCopyRunnerFixture();
    runner.removesStartLog = true;
    runner.exitsAfterRemovingStartLog = true;

    const result = await PackageSmokeTests.smokeAppImageAsync(app, parent.path, runner, processes, true);

    const output = PackageSmokeTests.withoutTimes(result.output);
    Assert.isTrue(output.includes(Resources.formatSmokeExtraction(path.join(result.folder, "extraction"), AppImageCopyRunnerFixture.EXTRACTED_BYTES)), result.output);
    Assert.isFalse(output.includes(Resources.formatSmokeMainEndedBeforeLauncher("exited with code 0", Resources.formatSmokeLogTail(path.join(result.folder, "main.log"),
      "main started"))), result.output);
  }

  @TestMethod
  public async reportsALogsFolderItCannotWatchAsync(): Promise<void> {
    await using app = await PackageSmokeTests.createAppAsync();
    await using parent = await PackageSmokeTests.createParentAsync();
    const processes = await PackageSmokeTests.createProcessesAsync(path.join(parent.path, "elf"), PackageSmokeTests.ELF);
    const runner = new AppImageCopyRunnerFixture();
    runner.makesLogs = false;
    runner.records = [];

    const result = await PackageSmokeTests.smokeAppImageAsync(app, parent.path, runner, processes, false);

    Assert.areEqual(1, result.exitCode);
    Assert.isTrue(result.output.includes(Resources.formatSmokeLogsUnwatchable(path.join(result.data, "logs"))), result.output);
    Assert.areEqual("SIGKILL", runner.main?.signals.join("|"));
  }

  private static async smokeUntilTheLaunchLimitAsync(app: InstalledAppFixture, parent: string, runner: AppImageCopyRunnerFixture, processes: string):
    Promise<readonly [Awaited<ReturnType<typeof PackageSmokeTests.smokeAppImageAsync>>, boolean]> {
    mock.timers.enable({ apis: ["setTimeout", "Date"] });
    try {
      let isWaiting = false;
      let isDone = false;
      void runner.launchWait.promise.then(() => {
        isWaiting = true;
      });
      const running = PackageSmokeTests.smokeAppImageAsync(app, parent, runner, processes, false);
      void running.then(() => {
        isDone = true;
      }, () => {
        isDone = true;
      });
      await PackageSmokeTests.tickUntilAsync(() => isWaiting);
      mock.timers.tick(Resources.smokeStartLimit - Resources.smokePollInterval);
      await new Promise<void>(resolve => setImmediate(resolve));
      const wasWaiting = !isDone;
      await PackageSmokeTests.tickUntilAsync(() => isDone);
      return [await running, wasWaiting];
    }
    finally {
      mock.timers.reset();
    }
  }

  private static async tickUntilAsync(condition: () => boolean): Promise<void> {
    for (;;) {
      await new Promise<void>(resolve => setImmediate(resolve));
      if (condition())
        return;
      mock.timers.tick(Resources.smokePollInterval);
    }
  }

  private static async createProcessesAsync(folder: string, program: Buffer): Promise<string> {
    const processes = path.join(folder, "proc");
    const file = path.join(folder, "program");
    const runtime = path.join(processes, String(SmokeRunnerFixture.RUNTIME));
    await mkdir(runtime, { recursive: true });
    await writeFile(file, program);
    for (const [id, parent, commandLine] of [
      [SmokeRunnerFixture.MAIN, 1, "/tmp/Sample.AppImage\0--no-sandbox\0"],
      [PackageSmokeTests.RENDERER, SmokeRunnerFixture.MAIN, "/tmp/.mount_Sample/sample-app\0--type=renderer\0"]
    ] as const) {
      await mkdir(path.join(processes, String(id)));
      await writeFile(path.join(processes, String(id), "status"), `Name:\tsample-app\nPPid:\t${parent}\nSeccomp:\t0\n`);
      await writeFile(path.join(processes, String(id), "cmdline"), commandLine);
    }
    await symlink(file, path.join(runtime, "exe"), "junction");
    return processes;
  }

  private static async createRestrictionAsync(folder: string, value: string): Promise<string> {
    const processes = path.join(folder, "proc");
    const file = path.join(processes, ...PackageSmokeTests.RESTRICTION.split("/").slice(2));
    await FolderFixture.ensureAsync(path.dirname(file));
    await writeFile(file, `${value}\n`);
    return processes;
  }

  private static async addWebViewModuleAsync(app: InstalledAppFixture): Promise<void> {
    const manifest = path.join(app.path, "package.json");
    const root = JsonReader.parse(await readFile(manifest, "utf8"));
    await writeFile(manifest, JSON.stringify({ ...root.toJson(), desktop: { ...root.readObject("desktop").toJson(), modules: ["browser"] } }));
    await app.writeAppFileAsync("src/modules/browser/module.json", JSON.stringify({
      id: "browser",
      version: "0.0.1",
      displayName: "Browser",
      description: "Shows web pages.",
      parts: ["window"],
      dependencies: {},
      contributes: {}
    }));
    await app.writeAppFileAsync("src/modules/browser/window/src/api/index.ts", String.empty);
    await app.writeAppFileAsync("src/modules/browser/webViews.json", "{}");
  }

  private static smokeAppImageAsync(app: InstalledAppFixture, parent: string, runner: AppImageCopyRunnerFixture, processes: string, extractsAndRuns: boolean,
    option: string = Resources.chromiumNoSandboxOption): Promise<{ readonly exitCode: number; readonly output: string; readonly folder: string; readonly data: string }> {
    return PackageSmokeTests.smokeAsync(app, parent, "linux", runner, [option], extractsAndRuns ? { APPIMAGE_EXTRACT_AND_RUN: "1" } : {},
      new RecordingTemporaryFolderFixture(parent), processes);
  }

  private static async createAppAsync(): Promise<InstalledAppFixture> {
    const app = await InstalledAppFixture.createAsync();
    await app.writeAppFileAsync("_build/package/electron-builder.json", JSON.stringify({ asarUnpack: [] }));
    await app.writeAppFileAsync("_build/package/electron/ffmpeg.dll", "library");
    await app.writeAppFileAsync(PackageSmokeTests.APP_IMAGE, "package");
    return app;
  }

  private static async createTrayAppAsync(isTrayIconOn: boolean): Promise<InstalledAppFixture> {
    const app = await PackageSmokeTests.createAppAsync();
    const manifest = JsonReader.parse(await readFile(path.join(app.path, "package.json"), "utf8"));
    await app.writeAppFileAsync("package.json", JSON.stringify({
      ...manifest.toJson(),
      desktop: { ...manifest.readObject("desktop").toJson(), settingDefaults: { "desktop.trayIcon": isTrayIconOn } }
    }));
    return app;
  }

  private static async createLastingAppAsync(fixtures: readonly string[]): Promise<InstalledAppFixture> {
    const app = await PackageSmokeTests.createAppAsync();
    await app.writeAppFileAsync(`${Resources.moduleFixtureFolder}/clock/module.json`, JSON.stringify({
      id: "clock",
      version: "0.0.1",
      displayName: "Clock",
      description: "A fixture module a package carries for its smoke.",
      parts: ["runtime"],
      dependencies: {},
      contributes: {}
    }));
    await app.writeAppFileAsync(`${Resources.moduleFixtureFolder}/clock/runtime/runtime-part.ts`, String.empty);
    await new PackageReport("macos-x64", false, false, false, [], fixtures).writeAsync(await app.writeAppFileAsync(`_build/package/${Resources.packageReportFile}`, String.empty));
    return app;
  }

  private static createEndingRunner(): SmokeRunnerFixture {
    const runner = new SmokeRunnerFixture();
    runner.mainExitCode = 1;
    runner.window = null;
    return runner;
  }

  private static createOtherUserRunner(isStarted: boolean, isRunning: boolean, refuses: boolean, endsOnRefusal: boolean, endsOnInstall: boolean = false,
    debugState: string | null = PackageSmokeTests.DEBUG_DISABLED): SmokeRunnerFixture {
    const runner = new SmokeRunnerFixture();
    runner.answer = (name, commandArguments, environment) => {
      if (name === path.basename("C:\\Windows\\System32\\whoami.exe") && commandArguments.join(" ") === "/priv /fo csv /nh")
        return Object.isNull(debugState)
          ? new ProcessResult(1, String.empty, "Access is denied.")
          : new ProcessResult(0, `"SeChangeNotifyPrivilege","Bypass traverse checking","Enabled"\r\n"SeDebugPrivilege","Debug programs","${debugState}"\r\n`, String.empty);
      if (name === "powershell.exe" && commandArguments.includes("-EncodedCommand") && Object.isUndefined(environment?.[Resources.heldProgramVariable])) {
        if (!isStarted)
          return new ProcessResult(1, String.empty, "Access is denied.");
        if (isRunning)
          runner.running.add(PackageSmokeTests.OTHER_APP);
        return new ProcessResult(0, `${String(PackageSmokeTests.OTHER_APP)}\r\n`, String.empty);
      }
      if (name === `${SmokeRunnerFixture.FILE_NAME}-1.2.3-windows-x64.exe` && runner.running.has(PackageSmokeTests.OTHER_APP) && refuses) {
        if (endsOnRefusal)
          runner.running.delete(PackageSmokeTests.OTHER_APP);
        return new ProcessResult(2, String.empty, "Sample App cannot be closed.");
      }
      if (name === `${SmokeRunnerFixture.FILE_NAME}-1.2.3-windows-x64.exe` && endsOnInstall)
        runner.running.delete(PackageSmokeTests.OTHER_APP);
      if (name === "taskkill.exe")
        runner.running.delete(PackageSmokeTests.OTHER_APP);
      return null;
    };
    return runner;
  }

  private static withAccount(runner: SmokeRunnerFixture, accounts: string[], created: ProcessResult = PackageSmokeTests.SUCCEEDED,
    removed: ProcessResult = PackageSmokeTests.SUCCEEDED): SmokeRunnerFixture {
    const answer = runner.answer;
    runner.answer = (name, commandArguments, environment) => {
      const script = Buffer.from(commandArguments.at(-1) ?? String.empty, "base64").toString("utf16le");
      const account = `${environment?.[Resources.smokeOtherUserVariable] ?? String.empty} ${String(environment?.[Resources.smokeOtherPasswordVariable]?.length ?? 0)}`;
      if (name === "powershell.exe" && script === Resources.smokeOtherAccountCreateScript) {
        accounts.push(`created ${account}`);
        return created;
      }
      if (name === "powershell.exe" && script === Resources.smokeOtherAccountRemoveScript) {
        accounts.push(`removed ${account}`);
        return removed;
      }
      return answer(name, commandArguments, environment);
    };
    return runner;
  }

  private static hostedEnvironment(parent: string): NodeJS.ProcessEnv {
    return { ...PackageSmokeTests.windowsEnvironment(parent), RUNNER_ENVIRONMENT: "github-hosted" };
  }

  private static async checkOtherUserFailsAsync(app: InstalledAppFixture, parent: string, runner: SmokeRunnerFixture, message: string, isEnded: boolean): Promise<void> {
    const result = await PausedClockFixture.withoutPausesAsync(() => PackageSmokeTests.smokeAsync(app, parent, "win32", runner, ["--running-app"],
      PackageSmokeTests.otherUserEnvironment(parent)), Resources.smokePollInterval);

    Assert.areEqual(1, result.exitCode, result.output);
    Assert.isTrue(result.output.endsWith(Resources.formatOutputLine(message)), result.output);
    Assert.areEqual(isEnded, runner.captured.includes(`taskkill.exe /T /F /PID ${String(PackageSmokeTests.OTHER_APP)}`), runner.captured.join("\n"));
  }

  private static otherUserEnvironment(parent: string): NodeJS.ProcessEnv {
    const environment = PackageSmokeTests.windowsEnvironment(parent);
    environment[Resources.smokeOtherUserVariable] = PackageSmokeTests.OTHER_USER;
    return environment;
  }

  private static windowsEnvironment(parent: string): NodeJS.ProcessEnv {
    return { LOCALAPPDATA: path.join(parent, "local"), APPDATA: path.join(parent, "roaming"), SystemRoot: "C:\\Windows", PATH: "/usr/bin" };
  }

  private static shortcutIn(parent: string): string {
    return path.join(parent, "roaming", "Microsoft", "Windows", "Start Menu", "Programs", `${SmokeRunnerFixture.PRODUCT_NAME}.lnk`);
  }

  private static withoutTimes(output: string): string {
    return output.replace(/^Installed in \d+\.\d s: .*\n/m, String.empty);
  }

  private static async smokeAsync(app: InstalledAppFixture, parent: string, platform: string, runner: SmokeRunnerFixture, smokeArguments: readonly string[] = [],
    environment: NodeJS.ProcessEnv = {}, folders: RecordingTemporaryFolderFixture = new RecordingTemporaryFolderFixture(parent), processes: string = "/proc"):
    Promise<{ readonly exitCode: number; readonly output: string; readonly folder: string; readonly data: string }> {
    const output = new PassThrough();
    const chunks: string[] = [];
    output.on("data", (t: Buffer) => chunks.push(t.toString()));
    const created = folders.created.length;
    const exitCode = await new PackageSmoke(app.path, platform, "x64", runner, folders, processes, environment, output).runAsync(smokeArguments);
    const folder = folders.created[created] ?? String.empty;
    return { exitCode, output: chunks.join(String.empty), folder, data: path.join(folder, "data") };
  }

  private static async createParentAsync(): Promise<{ readonly path: string } & AsyncDisposable> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-package-smoke-");
    return {
      path: folder,
      [Symbol.asyncDispose]: async (): Promise<void> => {
        await rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 25 });
      }
    };
  }

  private static async runAsync(root: string, smokeArguments: readonly string[], runner: ScriptedRunnerFixture = new ScriptedRunnerFixture(),
    folders: RecordingTemporaryFolderFixture = new RecordingTemporaryFolderFixture(tmpdir()), environment: NodeJS.ProcessEnv = {}):
    Promise<{ readonly exitCode: number; readonly output: string }> {
    const output = new PassThrough();
    const chunks: string[] = [];
    output.on("data", (t: Buffer) => chunks.push(t.toString()));
    const exitCode = await new PackageSmoke(root, "linux", "x64", runner, folders, "/proc", environment, output).runAsync(smokeArguments);
    return { exitCode, output: chunks.join(String.empty) };
  }
}
