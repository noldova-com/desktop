/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync, type FSWatcher, watch } from "node:fs";
import { appendFile, copyFile, mkdir, open, readdir, readFile, readlink, rename, stat } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";
import timers from "node:timers/promises";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { BuildException } from "../../exceptions/build.exception.ts";
import { ProductIdentity } from "../../models/packages/product-identity.ts";
import { RootManifest } from "../../models/packages/root-manifest.ts";
import type { InstalledPackage } from "../../models/packaging/installed-package.ts";
import type { ISmokeCopy } from "../../interfaces/i-smoke-copy.ts";
import { OtherUserAccount } from "../packaging/other-user-account.ts";
import { PackageInstaller } from "../packaging/package-installer.ts";
import { PackageLayout } from "../packaging/package-layout.ts";
import { PackagedArchitecture } from "../packaging/packaged-architecture.ts";
import { PackagedBackgroundProgram } from "../packaging/packaged-background-program.ts";
import { PackagedBundles } from "../packaging/packaged-bundles.ts";
import { PackagedModules } from "../packaging/packaged-modules.ts";
import { PackagedLastingTerminal } from "../packaging/packaged-lasting-terminal.ts";
import { PackagedWindow } from "../packaging/packaged-window.ts";
import { PackagedSandbox } from "../packaging/packaged-sandbox.ts";
import { PackagedPublisherCheck } from "../packaging/packaged-publisher-check.ts";
import { PackagedUnpackedFiles } from "../packaging/packaged-unpacked-files.ts";
import { DebianFields } from "../packaging/debian-fields.ts";
import { DebianInstall } from "../packaging/debian-install.ts";
import type { ISystemInstall } from "../../interfaces/i-system-install.ts";
import { MacInstall } from "../packaging/mac-install.ts";
import { EngineLicenses } from "../packaging/engine-licenses.ts";
import { ExtractedCopy } from "../packaging/extracted-copy.ts";
import { MountedAppImage } from "../packaging/mounted-app-image.ts";
import { SmokeAnswer } from "../packaging/smoke-answer.ts";
import { SmokeCopyEnding } from "../packaging/smoke-copy-ending.ts";
import { SandboxValidator } from "../desktop/sandbox.validator.ts";
import { UserNamespaces } from "../desktop/user-namespaces.ts";
import { ModuleCatalog } from "../modules/module-catalog.ts";
import type { PackageContents } from "../../models/packaging/package-contents.ts";
import type { PackedModule } from "../../models/packaging/packed-module.ts";
import { PackageMetadata } from "../../models/packaging/package-metadata.ts";
import { PackageReport } from "../../models/packaging/package-report.ts";
import { PackageTarget } from "../../models/packaging/package-target.ts";
import { UserPath } from "../packaging/user-path.ts";
import type { ProcessResult } from "../../models/processes/process-result.ts";
import { ProcessRunner } from "../processes/process-runner.ts";
import type { StartedProcess } from "../processes/started-process.ts";
import { TemporaryFolder } from "../processes/temporary-folder.ts";
import { FileErrors } from "../files/file-errors.ts";
import { FolderCreation } from "../files/folder-creation.ts";
import { Resources } from "../../resources.ts";

export class PackageSmoke {
  private readonly root: string;
  private readonly platform: string;
  private readonly architecture: string;
  private readonly runner: ProcessRunner;
  private readonly temporaryFolder: TemporaryFolder;
  private readonly processes: string;
  private readonly environment: NodeJS.ProcessEnv;
  private readonly output: Writable;
  private readonly contents: PackageContents | null;
  private readonly copyEnding: SmokeCopyEnding;
  private slug: string = String.empty;
  private folder: string | null = null;
  private runtime: number | null = null;
  private hasRuntimeOutlived: boolean = false;
  private hasRuntimeStopped: boolean = false;
  private sandboxOption: string | null = null;
  private isDebian: boolean = false;
  private isMacInstaller: boolean = false;
  private system: ISystemInstall | null = null;

  public constructor(root: string, platform: string, architecture: string, runner: ProcessRunner, temporaryFolder: TemporaryFolder, processes: string, environment: NodeJS.ProcessEnv, output: Writable,
    contents: PackageContents | null = null) {
    this.root = root;
    this.platform = platform;
    this.architecture = architecture;
    this.runner = runner;
    this.temporaryFolder = temporaryFolder;
    this.processes = processes;
    this.environment = environment;
    this.output = output;
    this.contents = contents;
    this.copyEnding = new SmokeCopyEnding(output, PackageSmoke.readTailAsync);
  }

  public async runAsync(smokeArguments: readonly string[]): Promise<number> {
    const isDebian = smokeArguments[0] === Resources.smokeDebianOption;
    const isMacInstaller = smokeArguments[0] === Resources.smokeMacInstallerOption;
    const rest = isDebian || isMacInstaller ? smokeArguments.slice(1) : smokeArguments;
    const [option, ...more] = rest;
    const isRunningApp = !isDebian && !isMacInstaller && option === Resources.smokeRunningAppOption;
    const passes = isRunningApp ? PackageSmoke.readPasses(more) : 1;
    if (Object.isNull(passes) || (!isRunningApp && rest.length > 1)
      || (!Object.isUndefined(option) && !(isDebian ? Resources.smokeSandboxOptions : isMacInstaller ? [] : Resources.smokeOptions).includes(option))) {
      this.output.write(Resources.smokeUsage);
      return Resources.usageExitCode;
    }
    this.sandboxOption = isRunningApp ? null : option ?? null;
    this.isDebian = isDebian;
    this.isMacInstaller = isMacInstaller;
    this.system = null;

    this.folder = null;
    this.runtime = null;
    this.hasRuntimeOutlived = false;
    this.hasRuntimeStopped = false;
    let hasFailed = false;
    try {
      if (option === Resources.smokeRemoveLeftoverOption)
        return await this.removeLeftoverAsync();
      await (isRunningApp ? this.checkRunningAppWithAccountAsync(more.includes(Resources.smokeOtherUserOption), passes) : this.checkAsync());
    }
    catch (error) {
      const isKnown = error instanceof BuildException;
      if (isKnown)
        this.output.write(Resources.formatOutputLine(error.message));
      await this.cleanUpAsync();
      if (!isKnown)
        throw error;
      hasFailed = true;
    }
    if (hasFailed || !await this.cleanUpAsync())
      return Resources.failureExitCode;
    await PackageReport.markStartedAsync(new PackageLayout(this.root).report);
    return 0;
  }

  private static readPasses(options: readonly string[]): number | null {
    let passes = 1;
    let rest = options;
    if (rest[0] === Resources.smokeOtherUserOption)
      rest = rest.slice(1);
    if (rest[0] === Resources.smokePassesOption) {
      const count = rest[1] ?? String.empty;
      if (!Resources.smokePassesPattern.test(count) || Number(count) > Resources.smokePassesLimit)
        return null;
      passes = Number(count);
      rest = rest.slice(2);
    }
    return rest.length === 0 ? passes : null;
  }

  private get extractsAndRuns(): boolean {
    return this.environment[Resources.appImageExtractAndRunVariable] === Resources.appImageExtractAndRunValue;
  }

  private async removeLeftoverAsync(): Promise<number> {
    let removed: string | null = null;
    if (PackageTarget.fromProcess(this.platform, this.architecture).platform === Resources.windowsTarget)
      removed = await new PackageInstaller(this.root, this.runner, this.environment)
        .removeWindowsLeftoverAsync(await ProductIdentity.readAsync(this.root), this.root, new UserPath(this.runner, this.root));
    this.output.write(Resources.formatOutputLine(removed ?? Resources.smokeNothingLeft));
    return 0;
  }

  private async checkAsync(): Promise<void> {
    const running = PackageTarget.fromProcess(this.platform, this.architecture);
    if (this.isDebian && running.platform !== Resources.linuxTarget)
      throw new BuildException(Resources.smokeDebianNotLinux);
    const publisher = this.environment[Resources.windowsPublisherVariable] ?? String.empty;
    delete this.environment[Resources.windowsPublisherVariable];
    const version = this.contents?.version ?? (await RootManifest.readAsync(this.root)).productVersion;
    const product = await ProductIdentity.readAsync(this.root);
    const target = running.withInstallFolder(product.installFolder);
    if (this.isMacInstaller && (target.platform !== Resources.macosTarget || !target.isFoldered))
      throw new BuildException(Resources.smokeMacInstallerNotFoldered);
    const report = await this.readReportAsync(target);
    const useMockKeychain = target.platform === Resources.macosTarget && !report?.isSigned;
    this.slug = product.slug;
    const folder = await this.temporaryFolder.createAsync(this.platform, Resources.smokeFolderPrefix);
    this.folder = folder;
    const installer = new PackageInstaller(this.root, this.runner, this.environment);
    const userPath = new UserPath(this.runner, folder);
    if (target.platform === Resources.windowsTarget)
      this.output.write(Resources.formatOutputLine(await installer.removeWindowsLeftoverAsync(product, folder, userPath) ?? Resources.smokeNothingLeft));
    const pathBefore = target.platform === Resources.windowsTarget ? await userPath.readAsync() : null;
    const started = Date.now();
    const installed = this.isDebian ? await this.installDebianAsync(target, product, version, folder)
      : this.isMacInstaller ? await this.installMacAsync(target, product, version, folder) : await installer.installAsync(target, product, version, folder);
    this.output.write(Resources.formatSmokeInstalled((Date.now() - started) / Resources.millisecondsPerSecond, installed.mainProcess));
    if (!Object.isNull(this.system))
      this.output.write(Resources.formatOutputLine(await this.system.verifyAsync()));
    if (target.platform === Resources.macosTarget) {
      await PackagedArchitecture.verifyTerminalStartAsync(installed.resources, target.architecture);
      this.output.write(Resources.formatOutputLine(await PackagedArchitecture.verifyAsync(path.resolve(installed.program, ...Resources.macBundleFromProgram), target.architecture, target.platform)));
    }
    await this.checkCookieEncryptionAsync(target, installed);
    this.output.write(Resources.formatOutputLine(await PackagedPublisherCheck.verifyAsync(path.join(installed.resources, Resources.packagedArchiveFile), publisher.length === 0 ? null : publisher)));
    this.output.write(Resources.formatOutputLine(await (Object.isNull(this.contents) ? PackagedUnpackedFiles.verifyAsync(installed.resources, new PackageLayout(this.root).configuration)
      : PackagedUnpackedFiles.verifyListAsync(installed.resources, this.contents.unpackedFiles))));
    this.output.write(Resources.formatOutputLine(await EngineLicenses.verifyPackagedAsync(installed.resources)));
    this.output.write(Resources.formatOutputLine(await PackagedBundles.verifyAsync(path.join(installed.resources, Resources.packagedArchiveFile))));
    if (!Object.isNull(installed.command))
      await this.requireOnPathAsync(userPath, installed.command, Resources.smokePathHoldsIntro);
    const requested = path.join(folder, Resources.smokeDataFolder);
    let data = requested;
    await this.requireNoRuntimeAsync(installed, data, folder, Resources.smokeMomentBeforeStart);
    this.output.write(Resources.formatSmokeNoRuntimeBeforeStart(this.slug));

    const log = path.join(folder, Resources.smokeMainLogFile);
    const logs = this.listLogFiles(log, data);
    const isSandboxed = target.platform === Resources.linuxTarget && await this.isSandboxExpectedAsync(folder);
    if (target.platform === Resources.macosTarget)
      this.output.write(useMockKeychain ? Resources.smokeMockKeychain : Resources.smokeLoginKeychain);
    const mainProcess = await this.startMainProcessAsync(installed, data, folder, log, useMockKeychain);
    let runtime: number;
    let copy: ISmokeCopy | null = null;
    try {
      const answer = await this.waitForRuntimeAsync(installed, data, folder, mainProcess, logs);
      data = this.locateRuntimeData(data);
      this.checkStarted(answer, version, data, Resources.smokeMomentAfterStart);
      const fixtures = report?.fixtures ?? [];
      const declared: readonly PackedModule[] = this.contents?.modules ?? await new ModuleCatalog(this.root).listBuildAsync(false, [], fixtures);
      this.output.write(Resources.formatOutputLine(PackagedModules.verify(SmokeAnswer.read(answer, t => t.toJson()), declared, target.platform)));
      this.output.write(Resources.formatOutputLine(await PackagedWindow.waitAsync({
        limit: Resources.smokeStartLimit,
        polls: Resources.smokeStartPolls,
        mainProcess,
        queryAsync: () => this.queryStatusAsync(installed, data, folder),
        readTailAsync: () => PackageSmoke.readTailAsync(logs),
        pauseAsync: () => timers.setTimeout(Resources.smokePollInterval)
      }, product.name, data !== requested)));
      if (target.platform === Resources.linuxTarget)
        this.output.write(Resources.formatOutputLine(await new PackagedSandbox(this.processes, timers.setTimeout).verifyAsync(mainProcess.id, isSandboxed)));
      if (target.platform === Resources.linuxTarget)
        await (Object.isNull(this.system)
          ? this.checkWindowlessCommandAsync(installed.mainProcess, [Resources.commandLineOption], Resources.smokeMomentAppImageCommandLine, version, data, folder)
          : this.checkWindowlessCommandAsync(path.posix.join(Resources.linuxCommandFolder, product.slug), [], Resources.smokeMomentDebianCommand, version, data, folder));
      if (!Object.isNull(installed.command))
        await this.checkPowerShellAsync(installed.command, version, data, folder);
      if (fixtures.includes(Resources.smokeLastingFixture))
        this.output.write(Resources.formatOutputLine(await PackagedLastingTerminal.verifyAsync({
          polls: Resources.smokeLastingPolls,
          runAsync: t => this.runToolsAsync(installed, t, data, folder, Resources.smokeLastingLimit),
          readRuntimeIdAsync: () => PackageSmoke.readDiscoveredIdAsync(data, Resources.runtimeDiscoverySegments),
          readHostIdAsync: () => PackageSmoke.readDiscoveredIdAsync(data, Resources.terminalHostDiscoverySegments),
          isRunning: t => this.runner.isRunning(t),
          kill: t => this.runner.kill(t),
          pauseAsync: () => timers.setTimeout(Resources.smokePollInterval)
        })));
      if (fixtures.length > 0)
        await this.checkBackgroundProgramAsync(installed, target, declared, version, folder);
      const found = await PackageSmoke.readRuntimeIdAsync(data);
      if (Object.isNull(found))
        throw new BuildException(Resources.formatSmokeDiscoveryNamesNoProcess(path.join(data, ...Resources.runtimeDiscoverySegments)));
      runtime = found;
      this.track(runtime);
      if (target.platform === Resources.linuxTarget && Object.isNull(this.system)) {
        copy = await this.requireCopyAsync(data, runtime, mainProcess, logs);
        await this.replaceAppImageAsync(installed, version, data, folder, runtime);
      }
      if (target.platform === Resources.macosTarget) {
        this.output.write(Resources.formatOutputLine(await PackageSmoke.requireFingersHeardAsync(logs)));
        this.output.write(Resources.formatOutputLine(await PackageSmoke.requireNotificationsReadAsync(logs)));
        await this.checkLinkedCommandAsync(path.join(installed.resources, Resources.commandFolder, product.slug), version, data, folder);
        await this.captureScreenAsync(target, folder);
      }

      const endsWithWindow = !Object.isNull(installed.command) && (await RootManifest.readSettingDefaultsAsync(this.root)).get(Resources.trayIconSetting) === false;
      if (!Object.isNull(installed.command)) {
        const entry = installer.createStartMenuEntry(product, product.installFolder, folder);
        if (endsWithWindow)
          await entry.closeLastWindowAsync(installed.program, mainProcess, () => PackageSmoke.readTailAsync(logs));
        else
          this.output.write(Resources.formatOutputLine(await entry.requireRestoredAsync(installed.program, mainProcess, timers.setTimeout, () => PackageSmoke.readTailAsync(logs))));
      }

      if (!endsWithWindow)
        await this.quitAsync(installed, data, folder);
      if (!await mainProcess.waitAsync(Resources.smokeQuitLimit)) {
        const tail = await PackageSmoke.readTailAsync(logs);
        throw new BuildException(endsWithWindow ? Resources.formatSmokeMainOutlivedWindow(tail) : Resources.formatSmokeMainDidNotExit(this.slug, tail));
      }
      if (mainProcess.exitCode !== 0)
        throw new BuildException(Resources.formatSmokeMainQuitBadly(mainProcess.ending, await PackageSmoke.readTailAsync(logs)));
      this.output.write(endsWithWindow ? Resources.smokeMainEndedWithWindow : Resources.smokeMainQuit);
      if (!Object.isNull(copy))
        await copy.requireOutlivesAsync(runtime, Resources.smokeMomentQuit);
    }
    finally {
      if (!mainProcess.hasExited)
        mainProcess.signal(Resources.killSignal);
    }
    if (!await this.waitForExitAsync(runtime, Resources.smokeStopPolls)) {
      this.hasRuntimeOutlived = true;
      throw new BuildException(Resources.formatSmokeRuntimeOutlived(runtime, await PackageSmoke.readTailAsync(logs)));
    }
    this.track(null);
    await this.requireNoRuntimeAsync(installed, data, folder, Resources.smokeMomentAfterRuntimeStopped);
    this.output.write(Resources.smokeRuntimeStopped);
    if (!Object.isNull(copy)) {
      await this.copyEnding.requireAsync(copy, Resources.smokeMomentStopped, path.join(data, ...Resources.smokeRuntimeLogSegments));
      await copy.checkKilledAsync({
        installed,
        data,
        folder,
        startMainProcessAsync: this.startMainProcessAsync.bind(this),
        waitForRuntimeAsync: this.waitForRuntimeAsync.bind(this),
        readRuntimeIdAsync: PackageSmoke.readRuntimeIdAsync,
        requireCopyAsync: this.requireCopyAsync.bind(this),
        waitForExitAsync: this.waitForExitAsync.bind(this),
        requireCopyEndedAsync: this.copyEnding.requireAsync.bind(this.copyEnding),
        track: this.track.bind(this)
      });
    }
    if (!Object.isNull(this.system)) {
      const system = this.system;
      this.system = null;
      this.output.write(Resources.formatOutputLine(await system.removeAsync()));
    }
    if (Object.isNull(installed.command))
      return;
    const entry = installer.createStartMenuEntry(product, product.installFolder, folder);
    const updateAsync = (): Promise<void> => installer.updateWindowsAsync(target, product, version, folder);
    await installer.uninstallWindowsOnceAsync(product, folder);
    this.output.write(Resources.formatOutputLine(entry.requireGone()));
    await updateAsync();
    this.output.write(Resources.formatOutputLine(await entry.requireUpdateAsync(installed.program, updateAsync,
      t => installer.updateWindowsWhileHeldAsync(target, product, version, folder, t))));
    await this.requireOnPathAsync(userPath, installed.command, Resources.smokePathHoldsAgainIntro);
    const elsewhere = path.win32.join(Resources.smokeOfflineFolder, path.basename(installed.program));
    this.output.write(Resources.formatOutputLine(await entry.requireOthersKeptAsync(elsewhere, async () => {
      await updateAsync();
      await installer.uninstallWindowsAsync(target, product, version, folder);
    })));
    const pathAfter = await userPath.readAsync();
    if (pathAfter !== pathBefore)
      throw new BuildException(Resources.formatSmokePathChanged(pathAfter, pathBefore));
    this.output.write(Resources.smokeUninstalled);
  }

  private async checkRunningAppWithAccountAsync(isOtherUser: boolean, passes: number): Promise<void> {
    if (!isOtherUser)
      return this.checkRunningAppAsync(this.environment, passes);
    if (this.environment[Resources.runnerEnvironmentVariable] !== Resources.githubHostedRunner) {
      this.output.write(Resources.smokeOtherAccountNotHosted);
      return this.checkRunningAppAsync(this.environment, passes);
    }
    const account = await OtherUserAccount.createAsync(this.runner, this.root, this.environment);
    this.output.write(Resources.formatSmokeOtherAccountCreated(account.name));
    try {
      await this.checkRunningAppAsync(account.environment, passes);
    }
    catch (error) {
      const failure = await account.removeAsync();
      this.output.write(Object.isNull(failure) ? Resources.formatSmokeOtherAccountRemoved(account.name) : Resources.formatOutputLine(failure));
      throw error;
    }
    const failure = await account.removeAsync();
    if (!Object.isNull(failure))
      throw new BuildException(failure);
    this.output.write(Resources.formatSmokeOtherAccountRemoved(account.name));
  }

  private async checkRunningAppAsync(environment: NodeJS.ProcessEnv, passes: number): Promise<void> {
    const running = PackageTarget.fromProcess(this.platform, this.architecture);
    if (running.platform !== Resources.windowsTarget)
      throw new BuildException(Resources.smokeRunningAppNotWindows);
    const manifest = await RootManifest.readAsync(this.root);
    const product = await ProductIdentity.readAsync(this.root);
    const target = running.withInstallFolder(product.installFolder);
    this.slug = product.slug;
    const folder = await this.temporaryFolder.createAsync(this.platform, Resources.smokeFolderPrefix);
    this.folder = folder;
    const installer = new PackageInstaller(this.root, this.runner, environment);
    this.output.write(Resources.formatOutputLine(await installer.removeWindowsLeftoverAsync(product, folder, new UserPath(this.runner, folder)) ?? Resources.smokeNothingLeft));
    const installed = await installer.installAsync(target, product, manifest.productVersion, folder);
    let data = path.join(folder, Resources.smokeDataFolder);
    const log = path.join(folder, Resources.smokeMainLogFile);
    const logs = this.listLogFiles(log, data);
    const held = path.join(path.dirname(installed.mainProcess), Resources.smokeHeldFolder, path.basename(process.execPath));
    await mkdir(path.dirname(held));
    await copyFile(process.execPath, held);
    const mainProcess = await this.startMainProcessAsync(installed, data, folder, log);
    const heldProcess = await this.runner.startAsync(held, Resources.smokeHeldArguments, folder, path.join(folder, Resources.smokeHeldLogFile));
    try {
      const answer = await this.waitForRuntimeAsync(installed, data, folder, mainProcess, logs);
      data = this.locateRuntimeData(data);
      this.checkStarted(answer, manifest.productVersion, data, Resources.smokeMomentAfterStart);
      const runtime = await PackageSmoke.readRuntimeIdAsync(data);
      if (Object.isNull(runtime))
        throw new BuildException(Resources.formatSmokeDiscoveryNamesNoProcess(path.join(data, ...Resources.runtimeDiscoverySegments)));
      this.track(runtime);
      const reinstall = await installer.reinstallWindowsAsync(target, product, manifest.productVersion, folder);
      if (!reinstall.isSuccessful)
        throw new BuildException(Resources.formatSmokeReinstallRefused(reinstall.exitCode, reinstall.text));
      const left: string[] = [];
      if (!await mainProcess.waitAsync(Resources.smokeKillLimit))
        left.push(Resources.formatSmokeLeftProcess(Resources.smokeMainProcessName, mainProcess.id));
      if (!await this.waitForExitAsync(runtime, Resources.smokeKillPolls))
        left.push(Resources.formatSmokeLeftProcess(Resources.smokeRuntimeName, runtime));
      if (!await heldProcess.waitAsync(Resources.smokeKillLimit))
        left.push(Resources.formatSmokeLeftProcess(held, heldProcess.id));
      if (left.length > 0)
        throw new BuildException(Resources.formatSmokeRunningAppLeft(left));
      this.track(null);
      this.output.write(Resources.smokeRunningAppEnded);
    }
    finally {
      if (!mainProcess.hasExited)
        mainProcess.signal(Resources.killSignal);
      if (!heldProcess.hasExited)
        heldProcess.signal(Resources.killSignal);
    }
    this.output.write(Resources.formatSmokeHeldUninstallRefused(await installer.uninstallWhileHeldAsync(product, folder)));
    await this.checkOtherUserAndUninstallAsync(installer, installed, target, product, manifest.productVersion, folder, environment);
    for (let pass = 2; pass <= passes; pass++) {
      this.output.write(Resources.formatSmokeOtherUserPass(pass, passes));
      const again = await installer.installAsync(target, product, manifest.productVersion, folder);
      await this.checkOtherUserAndUninstallAsync(installer, again, target, product, manifest.productVersion, folder, environment);
    }
  }

  private async checkOtherUserAndUninstallAsync(installer: PackageInstaller, installed: InstalledPackage, target: PackageTarget, product: ProductIdentity, version: string,
    folder: string, environment: NodeJS.ProcessEnv): Promise<void> {
    await this.checkOtherUserAsync(installer, installed, target, product, version, folder, environment);
    await installer.uninstallWindowsAsync(target, product, version, folder);
    this.output.write(Resources.smokeUninstalled);
  }

  private async checkOtherUserAsync(installer: PackageInstaller, installed: InstalledPackage, target: PackageTarget, product: ProductIdentity, version: string,
    folder: string, environment: NodeJS.ProcessEnv): Promise<void> {
    const user = environment[Resources.smokeOtherUserVariable] ?? String.empty;
    if (user.length === 0) {
      this.output.write(Resources.smokeOtherUserSkipped);
      return;
    }
    const canDebug = await installer.canDebugAsync(folder);
    const started = await installer.startForOtherUserAsync(installed.mainProcess, folder);
    const processId = Number(started.output.trim());
    if (!started.isSuccessful || !Number.isSafeInteger(processId) || processId <= 0)
      throw new BuildException(Resources.formatSmokeOtherUserNotStarted(user, started.exitCode, started.text));
    try {
      if (!this.runner.isRunning(processId))
        throw new BuildException(Resources.formatSmokeOtherUserEnded(user, processId, Resources.smokeMomentBeforeReinstall));
      const reinstall = await installer.reinstallWindowsAsync(target, product, version, folder);
      const isRunning = this.runner.isRunning(processId);
      if (reinstall.isSuccessful && isRunning)
        throw new BuildException(Resources.formatSmokeOtherUserReinstalled(user));
      if (canDebug && !reinstall.isSuccessful)
        throw new BuildException(Resources.formatSmokeOtherUserNotClosed(user, reinstall.exitCode));
      if (reinstall.isSuccessful && !canDebug)
        throw new BuildException(Resources.formatSmokeOtherUserClosedWithoutDebug(user));
      if (reinstall.isSuccessful) {
        this.output.write(Resources.formatSmokeOtherUserClosed(user));
        return;
      }
      if (!isRunning)
        throw new BuildException(Resources.formatSmokeOtherUserEnded(user, processId, Resources.smokeMomentAfterReinstall));
      this.output.write(Resources.formatSmokeOtherUserRefused(user, reinstall.exitCode));
    }
    finally {
      await this.runner.captureAsync(Resources.taskkillCommand, [...Resources.taskkillTreeArguments, String(processId)], folder, Resources.smokeCommandLimit);
    }
  }

  private async installDebianAsync(target: PackageTarget, product: ProductIdentity, version: string, folder: string): Promise<InstalledPackage> {
    const file = path.join(new PackageLayout(this.root).output, target.formatFileName(product.name, version, Resources.debianPackageTarget));
    this.output.write(Resources.formatOutputLine(await new DebianFields(this.runner, file, folder).verifyAsync((await PackageMetadata.readAsync(this.root)).license)));
    this.system = await DebianInstall.installAsync(this.runner, file, product.slug, product.installFolder, folder, product.applicationId, product.isManyWindows, this.output);
    return this.system.installed;
  }

  private async installMacAsync(target: PackageTarget, product: ProductIdentity, version: string, folder: string): Promise<InstalledPackage> {
    const file = path.join(new PackageLayout(this.root).output, target.formatFileName(product.name, version, Resources.macInstallerTarget));
    this.system = await MacInstall.installAsync(this.runner, file, product, folder);
    return this.system.installed;
  }

  private async checkCookieEncryptionAsync(target: PackageTarget, installed: InstalledPackage): Promise<void> {
    const binary = target.platform === Resources.macosTarget ? path.join(installed.resources, ...Resources.macFuseBinarySegments) : installed.program;
    const isEncrypted = PackageSmoke.readFuse(binary, await readFile(binary), Resources.cookieEncryptionFuse);
    const hasWebViews = this.contents?.hasWebViews ?? await new ModuleCatalog(this.root).hasWebViewsAsync();
    if (isEncrypted !== hasWebViews)
      throw new BuildException(hasWebViews ? Resources.formatSmokeCookiesUnencrypted(binary) : Resources.formatSmokeCookiesEncrypted(binary));
    this.output.write(Resources.formatSmokeCookieEncryption(isEncrypted));
  }

  private async requireOnPathAsync(userPath: UserPath, command: string, intro: string): Promise<void> {
    const entry = path.dirname(command);
    const value = await userPath.readAsync();
    const count = UserPath.count(value, entry);
    if (count !== 1)
      throw new BuildException(Resources.formatSmokePathCount(entry, count, value));
    this.output.write(Resources.formatSmokePathHolds(intro, entry));
  }

  private async checkPowerShellAsync(command: string, version: string, data: string, folder: string): Promise<void> {
    const line = Resources.formatPowerShellStatusLine(path.parse(command).name, path.join(folder, Resources.smokeDeviceFolder), data);
    const status = await this.runner.captureAsync(Resources.powershellCommand, [...Resources.powerShellOptions, line], folder, Resources.smokeCommandLimit, this.createCommandEnvironment(command));
    if (!status.isSuccessful)
      throw new BuildException(Resources.formatSmokePowerShellFailed(this.slug, status.exitCode, status.text));
    this.checkStarted(status.output, version, data, Resources.smokeMomentPowerShell);
  }

  private async checkLinkedCommandAsync(command: string, version: string, data: string, folder: string): Promise<void> {
    const link = path.join(folder, path.basename(command));
    await this.runner.requireAsync(Resources.linkCommand, [Resources.linkSymbolicOption, command, link], folder, Resources.smokeCommandLimit);
    const status = await this.runner.captureAsync(link, PackageSmoke.formatArguments(Resources.smokeStatusArguments, data, folder), folder, Resources.smokeCommandLimit, this.environment);
    if (!status.isSuccessful)
      throw new BuildException(Resources.formatSmokeLinkFailed(this.slug, command, status.exitCode, status.text));
    this.checkStarted(status.output, version, data, Resources.smokeMomentLink);
  }

  private async checkBackgroundProgramAsync(installed: InstalledPackage, target: PackageTarget, declared: readonly PackedModule[], version: string, folder: string): Promise<void> {
    const program = path.join(installed.resources, Resources.backgroundProgramFolder, target.nameBackgroundProgram(this.slug));
    const data = path.join(folder, Resources.smokeBackgroundDataFolder);
    const log = path.join(folder, Resources.smokeBackgroundLogFile);
    const logs = [log, path.join(data, ...Resources.smokeRuntimeLogSegments)];
    const answer = await PackagedBackgroundProgram.verifyAsync({
      polls: Resources.smokeStartPolls,
      limit: Resources.smokeQuitLimit,
      startAsync: t => this.runner.startAsync(program, [...t, Resources.dataDirectoryOption, data], folder, log),
      runAsync: (t, environment) => this.runner.captureAsync(program, t.includes(Resources.smokeStatusCommand) ? PackageSmoke.formatArguments(t, data, folder) : t, folder,
        Resources.smokeCommandLimit, { ...this.environment, ...environment }),
      readTailAsync: () => PackageSmoke.readTailAsync(logs),
      findAddonFailureAsync: () => PackageSmoke.findLineAsync(logs, t => Resources.smokeBackgroundAddonFailure.test(t)),
      pauseAsync: () => timers.setTimeout(Resources.smokePollInterval)
    });
    this.checkStarted(answer, version, data, Resources.smokeMomentBackgroundProgram);
    this.output.write(Resources.formatOutputLine(PackagedModules.verify(SmokeAnswer.read(answer, t => t.toJson()), declared, target.platform)));
  }

  private async checkWindowlessCommandAsync(command: string, commandArguments: readonly string[], moment: string, version: string, data: string, folder: string): Promise<void> {
    const environment = Object.fromEntries(Object.entries(this.environment).filter(([name]) => !Resources.displayVariables.includes(name)));
    const status = await this.runner.captureAsync(command, PackageSmoke.formatArguments([...commandArguments, ...Resources.smokeStatusArguments], data, folder), folder,
      Resources.smokeCommandLimit, environment);
    if (!status.isSuccessful)
      throw new BuildException(Resources.formatSmokeWindowlessCommandFailed(this.slug, moment, status.exitCode, status.text));
    this.checkStarted(status.output, version, data, moment);
  }

  private createCommandEnvironment(command: string): NodeJS.ProcessEnv {
    const isPath = ([name]: readonly [string, unknown]): boolean => name.toUpperCase() === Resources.pathVariable;
    const paths = Object.entries(this.environment).filter(t => isPath(t)).map(([, value]) => String(value));
    const others = Object.entries(this.environment).filter(t => !isPath(t));
    return { ...Object.fromEntries(others), [Resources.pathVariable]: [path.dirname(command), ...paths].join(path.win32.delimiter) };
  }

  private async isSandboxExpectedAsync(folder: string): Promise<boolean> {
    if (this.sandboxOption === Resources.chromiumNoSandboxOption) {
      this.output.write(Resources.smokeNoSandboxNotice);
      return false;
    }
    if (this.sandboxOption === Resources.smokeRequireSandboxOption) {
      this.output.write(Resources.smokeRequireSandboxNotice);
      return true;
    }
    if (this.sandboxOption === Resources.smokeRequireFallbackOption) {
      this.output.write(Resources.smokeRequireFallbackNotice);
      return false;
    }
    if (this.isDebian) {
      this.output.write(Resources.smokeDebianSandboxNotice);
      return true;
    }
    const refusal = await UserNamespaces.findRefusalAsync(t => SandboxValidator.readOptionalTextAsync(path.join(this.processes, t.slice(Resources.procFolder.length))));
    const canEnter = await UserNamespaces.canEnterAsync(async (command, commandArguments) =>
      (await this.runner.captureAsync(command, commandArguments, folder, Resources.namespaceProbeLimit)).exitCode);
    if (!canEnter)
      this.output.write(Resources.formatSmokeProbeFails(refusal));
    else if (!Object.isNull(refusal))
      this.output.write(Resources.formatSmokeProbeRuns(refusal));
    return canEnter;
  }

  private async readReportAsync(target: PackageTarget): Promise<PackageReport | null> {
    const file = new PackageLayout(this.root).report;
    if (target.platform !== Resources.macosTarget)
      return PackageReport.readAsync(file);
    if (!existsSync(file)) {
      if (!Object.isUndefined(this.environment[Resources.githubActionsVariable]) || (this.isMacInstaller && !Object.isNull(this.contents)))
        throw new BuildException(Resources.formatReportMissing(target.id));
      return null;
    }
    const report = await PackageReport.readAsync(file).catch(() => null);
    if (Object.isNull(report) || report.target !== target.id)
      throw new BuildException(Resources.formatSmokeReportInvalid(file, target.id));
    return report;
  }

  private startMainProcessAsync(installed: InstalledPackage, data: string, folder: string, log: string, useMockKeychain: boolean = false): Promise<StartedProcess> {
    const options = [Resources.formatOptionValue(Resources.deviceDirectoryOption, path.join(folder, Resources.smokeDeviceFolder)), Resources.formatOptionValue(Resources.dataDirectoryOption, data)];
    if (this.sandboxOption === Resources.chromiumNoSandboxOption)
      options.push(Resources.chromiumNoSandboxOption);
    if (useMockKeychain)
      options.push(Resources.chromiumMockKeychainOption);
    return this.runner.startAsync(installed.mainProcess, options, folder, log);
  }

  private async requireCopyAsync(data: string, runtime: number, mainProcess: StartedProcess, mainLogs: readonly string[]): Promise<ISmokeCopy> {
    const logs = path.join(data, Resources.logsFolder);
    await PackageSmoke.waitForLaunchAsync(logs, mainProcess, mainLogs);
    const records = (await readdir(logs)).filter(t => Resources.smokeCopyRecordPattern.test(t)).map(t => path.join(logs, t));
    if (this.extractsAndRuns) {
      const [record = String.empty] = records;
      const extraction = records.length === 1 ? SmokeAnswer.read(await readFile(record, Resources.textEncoding), t => t.readString(Resources.copyRecordExtractionField)) : null;
      if (Object.isNull(extraction) || !existsSync(extraction))
        throw new BuildException(Resources.formatSmokeExtractionRecords(logs, records.length));
      this.output.write(Resources.formatSmokeExtraction(extraction, await PackageSmoke.measureAsync(extraction)));
      return new ExtractedCopy(record, extraction);
    }
    if (records.length > 0) {
      const texts = await Promise.all(records.map(t => readFile(t, Resources.textEncoding).catch((error: unknown) => String(error))));
      throw new BuildException(Resources.formatSmokeMountedCopyRecords(logs, records.length, texts));
    }
    return await MountedAppImage.findAsync(this.processes, readlink, runtime, this.runner, PackageSmoke.readRuntimeIdAsync.bind(PackageSmoke, data), this.output);
  }

  private async replaceAppImageAsync(installed: InstalledPackage, version: string, data: string, folder: string, runtime: number): Promise<void> {
    const replacement = `${installed.mainProcess}${Resources.smokeReplacementSuffix}`;
    await copyFile(installed.mainProcess, replacement);
    await rename(replacement, installed.mainProcess);
    const program = await readlink(path.join(this.processes, String(runtime), Resources.procProgramLink));
    const magic = Buffer.alloc(Resources.elfMagic.length);
    const file = await open(program);
    try {
      await file.read(magic, 0, magic.length, 0);
    }
    finally {
      await file.close();
    }
    if (magic.toString(Resources.elfMagicEncoding) !== Resources.elfMagic)
      throw new BuildException(Resources.formatSmokeProgramUnreadable(program));
    const status = await this.queryStatusAsync(installed, data, folder);
    if (!status.isSuccessful)
      throw new BuildException(Resources.formatSmokeStatusAfterReplace(this.slug, status.exitCode, status.text));
    this.checkStarted(status.output, version, data, Resources.smokeMomentReplaced);
  }

  private static async measureAsync(folder: string): Promise<number> {
    let size = 0;
    for (const entry of (await readdir(folder, { recursive: true, withFileTypes: true })).filter(t => t.isFile()))
      size += (await stat(path.join(entry.parentPath, entry.name))).size;
    return size;
  }

  private track(runtime: number | null): void {
    this.runtime = runtime;
    this.hasRuntimeStopped = Object.isNull(runtime);
  }

  private async cleanUpAsync(): Promise<boolean> {
    if (Object.isNull(this.folder))
      return true;
    const problems: string[] = [];
    const ending = await this.endRuntimeAsync(this.folder);
    if (!Object.isNull(ending))
      problems.push(ending);
    const system = this.system;
    this.system = null;
    if (!Object.isNull(system)) {
      try {
        this.output.write(Resources.formatOutputLine(await system.removeAsync()));
      }
      catch (error) {
        problems.push(Resources.formatSmokeSystemInstallNotRemoved(system.packageName, error));
      }
    }
    try {
      await this.temporaryFolder.removeAsync(this.folder);
    }
    catch (error) {
      problems.push(Resources.formatSmokeFolderNotRemoved(this.folder, error));
    }
    this.folder = null;
    if (problems.length > 0)
      this.output.write(Resources.formatSmokeCleanUpFailed(problems));
    return problems.length === 0;
  }

  private async endRuntimeAsync(folder: string): Promise<string | null> {
    let runtime = this.runtime;
    try {
      if (Object.isNull(runtime) && !this.hasRuntimeStopped)
        runtime = await PackageSmoke.readRuntimeIdAsync(this.locateRuntimeData(path.join(folder, Resources.smokeDataFolder)));
      if (Object.isNull(runtime) || (!this.hasRuntimeOutlived && await this.waitForExitAsync(runtime, Resources.smokeStopPolls)))
        return null;
      this.runner.kill(runtime);
      if (await this.waitForExitAsync(runtime, Resources.smokeKillPolls))
        return null;
      return Resources.formatSmokeRuntimeNotEnded(runtime);
    }
    catch (error) {
      if (Object.isNull(runtime))
        return Resources.formatSmokeDiscoveryUnreadable(folder, error);
      return Resources.formatSmokeRuntimeEndFailed(runtime, error);
    }
  }

  private static async readTailAsync(logs: readonly string[]): Promise<string> {
    const tails: string[] = [];
    for (const log of logs) {
      const text = await PackageSmoke.readOptionalAsync(log);
      if (!Object.isNull(text))
        tails.push(Resources.formatSmokeLogTail(log, text.slice(-Resources.smokeLogTailLength)));
    }
    return tails.join(Resources.lineSeparator);
  }

  private static async requireFingersHeardAsync(logs: readonly string[]): Promise<string> {
    const line = await PackageSmoke.findLineAsync(logs, t => t.includes(Resources.smokeFingersNotHeard));
    if (!Object.isUndefined(line))
      throw new BuildException(Resources.formatSmokeFingersNotHeard(line));
    return Resources.smokeFingersHeard;
  }

  private static async requireNotificationsReadAsync(logs: readonly string[]): Promise<string> {
    const line = await PackageSmoke.findLineAsync(logs, t => t.includes(Resources.smokeNotificationsNotRead));
    if (!Object.isUndefined(line))
      throw new BuildException(Resources.formatSmokeNotificationsNotRead(line));
    return Resources.smokeNotificationsRead;
  }

  private static async findLineAsync(logs: readonly string[], isSought: (line: string) => boolean): Promise<string | undefined> {
    const texts = await Promise.all(logs.map(t => PackageSmoke.readOptionalAsync(t)));
    return texts.flatMap(t => t?.split(Resources.lineSeparator) ?? []).find(isSought);
  }

  private static readFuse(binary: string, content: Buffer, fuse: number): boolean {
    const sentinel = content.indexOf(Resources.electronFuseSentinel);
    const wire = sentinel + Resources.electronFuseSentinel.length;
    const state = content[wire + Resources.electronFuseHeaderLength + fuse];
    if (sentinel < 0 || content[wire] !== Resources.electronFuseWireVersion || fuse >= (content[wire + 1] ?? 0)
      || (state !== Resources.electronFuseEnabled && state !== Resources.electronFuseDisabled))
      throw new BuildException(Resources.formatSmokeNoFuseWire(binary, fuse));
    return state === Resources.electronFuseEnabled;
  }

  private static readRuntimeIdAsync(data: string): Promise<number | null> {
    return PackageSmoke.readDiscoveredIdAsync(data, Resources.runtimeDiscoverySegments);
  }

  private static async readDiscoveredIdAsync(data: string, segments: readonly string[]): Promise<number | null> {
    const text = await PackageSmoke.readOptionalAsync(path.join(data, ...segments));
    return Object.isNull(text) ? null : SmokeAnswer.read(text, t => t.readNumber(Resources.discoveryProcessIdField));
  }

  private static async readOptionalAsync(file: string): Promise<string | null> {
    try {
      return await readFile(file, Resources.textEncoding);
    }
    catch (error) {
      if (FileErrors.codeOf(error) === Resources.fileNotFoundCode)
        return null;
      throw error;
    }
  }

  private runCommandLineAsync(installed: InstalledPackage, commandArguments: readonly string[], data: string, folder: string, limit: number): Promise<ProcessResult> {
    if (!Object.isNull(installed.command)) {
      return this.runner.captureAsync(Resources.windowsCommandShell,
        [...Resources.windowsCommandShellOptions, path.parse(installed.command).name, ...PackageSmoke.formatArguments(commandArguments, data, folder)],
        folder, limit, this.createCommandEnvironment(installed.command));
    }
    return this.runToolsAsync(installed, commandArguments, data, folder, limit);
  }

  private runToolsAsync(installed: InstalledPackage, commandArguments: readonly string[], data: string, folder: string, limit: number): Promise<ProcessResult> {
    return this.runner.captureAsync(installed.program,
      [path.join(installed.resources, Resources.packagedArchiveFile, ...Resources.desktopToolsEntrySegments), ...PackageSmoke.formatArguments(commandArguments, data, folder)],
      folder, limit, { ...this.environment, [Resources.runAsNodeVariable]: Resources.runAsNodeValue });
  }

  private queryStatusAsync(installed: InstalledPackage, data: string, folder: string): Promise<ProcessResult> {
    return this.runCommandLineAsync(installed, Resources.smokeStatusArguments, data, folder, Resources.smokeCommandLimit);
  }

  private static formatArguments(commandArguments: readonly string[], data: string, folder: string): readonly string[] {
    return [...commandArguments, Resources.deviceDirectoryOption, path.join(folder, Resources.smokeDeviceFolder), Resources.dataDirectoryOption, data];
  }

  private async requireNoRuntimeAsync(installed: InstalledPackage, data: string, folder: string, moment: string): Promise<void> {
    const status = await this.queryStatusAsync(installed, data, folder);
    if (status.exitCode !== Resources.smokeNoRuntimeExitCode)
      throw new BuildException(Resources.formatSmokeStatusNotNoRuntime(this.slug, moment, status.exitCode, status.text));
  }

  private listLogFiles(log: string, data: string): string[] {
    const logs = [log, path.join(data, ...Resources.smokeDataLogSegments)];
    if (this.platform === Resources.windowsPlatform)
      logs.push(path.join(data + Resources.smokeElevatedSuffix, ...Resources.smokeDataLogSegments));
    return logs;
  }

  private locateRuntimeData(requested: string): string {
    const elevated = requested + Resources.smokeElevatedSuffix;
    return this.platform === Resources.windowsPlatform && existsSync(path.join(elevated, ...Resources.runtimeDiscoverySegments)) ? elevated : requested;
  }

  private async waitForRuntimeAsync(installed: InstalledPackage, data: string, folder: string, mainProcess: StartedProcess, logs: readonly string[]): Promise<string> {
    for (let poll = 1; ; poll++) {
      const status = await this.queryStatusAsync(installed, this.locateRuntimeData(data), folder);
      if (status.isSuccessful)
        return status.output;
      if (mainProcess.hasExited)
        throw new BuildException(Resources.formatSmokeMainEndedBeforeRuntime(mainProcess.ending, await PackageSmoke.readTailAsync(logs)));
      if (poll > Resources.smokeStartPolls)
        throw new BuildException(Resources.formatSmokeRuntimeNoAnswer(this.slug, status.exitCode, status.text, await PackageSmoke.readTailAsync(logs)));
      await timers.setTimeout(Resources.smokePollInterval);
    }
  }

  private static async waitForLaunchAsync(logs: string, mainProcess: StartedProcess, mainLogs: readonly string[]): Promise<void> {
    const removed = Promise.withResolvers<boolean>();
    const limit = new AbortController();
    const fail = (error: unknown): void => removed.reject(new BuildException(Resources.formatSmokeLogsUnwatchable(logs), new ExceptionOptions(error)));
    const check = (): void => void PackageSmoke.hasStartLogAsync(logs).then(t => {
      if (!t)
        removed.resolve(true);
    }, removed.reject);
    const watchers: FSWatcher[] = [];
    const recheck = setInterval(check, Resources.smokePollInterval);
    try {
      try {
        for (const name of (await readdir(logs)).filter(t => Resources.smokeStartLogPattern.test(t)))
          PackageSmoke.watchStartLog(path.join(logs, name), check, fail, watchers);
      }
      catch (error) {
        fail(error);
      }
      const isRemoved = await Promise.race([removed.promise, PackageSmoke.waitForLaunchEndingAsync(logs, mainProcess, mainLogs, limit.signal)]);
      if (!isRemoved)
        throw new BuildException(Resources.formatSmokeMainEndedBeforeLauncher(mainProcess.ending, await PackageSmoke.readTailAsync(mainLogs)));
    }
    finally {
      clearInterval(recheck);
      limit.abort();
      for (const watcher of watchers)
        watcher.close();
    }
  }

  private static watchStartLog(file: string, check: () => void, fail: (error: unknown) => void, watchers: FSWatcher[]): void {
    try {
      watchers.push(watch(file, check).once(Resources.errorEvent, fail));
    }
    catch (error) {
      if (existsSync(file))
        throw error;
    }
  }

  private static async waitForLaunchEndingAsync(logs: string, mainProcess: StartedProcess, mainLogs: readonly string[], signal: AbortSignal): Promise<boolean> {
    if (!await PackageSmoke.hasStartLogAsync(logs))
      return true;
    return await Promise.race([
      mainProcess.waitForExitAsync().then(async () => !await PackageSmoke.hasStartLogAsync(logs)),
      timers.setTimeout(Resources.smokeStartLimit, undefined, { signal }).then(async () => {
        throw new BuildException(Resources.formatSmokeLauncherKeptStartLog(logs, await PackageSmoke.readTailAsync(mainLogs)));
      })
    ]);
  }

  private static async hasStartLogAsync(logs: string): Promise<boolean> {
    return (await readdir(logs)).some(t => Resources.smokeStartLogPattern.test(t));
  }

  private checkStarted(answer: string, version: string, data: string, moment: string): void {
    const reportedVersion = SmokeAnswer.read(answer, t => t.readObject(Resources.statusBuildField).readString(Resources.statusVersionField));
    const directory = SmokeAnswer.read(answer, t => t.readString(Resources.statusDataDirectoryField));
    if (Object.isNull(reportedVersion) || Object.isNull(directory))
      throw new BuildException(Resources.formatSmokeStatusIncomplete(this.slug, answer));
    if (reportedVersion !== version || directory !== data)
      throw new BuildException(Resources.formatSmokeStatusMismatch(this.slug, reportedVersion, directory, version, data));
    this.output.write(Resources.formatSmokeStatusReported(this.slug, moment, reportedVersion, directory));
  }

  private async waitForExitAsync(runtime: number, polls: number): Promise<boolean> {
    for (let poll = 1; this.runner.isRunning(runtime); poll++) {
      if (poll > polls)
        return false;
      await timers.setTimeout(Resources.smokePollInterval);
    }
    return true;
  }

  private async captureScreenAsync(target: PackageTarget, folder: string): Promise<void> {
    const evidence = new PackageLayout(this.root).smoke;
    const file = path.join(evidence, Resources.formatSmokeScreenshotFile(target.platform, target.architecture));
    await FolderCreation.createAsync(evidence);
    const result = await this.runner.captureAsync(Resources.smokeScreenCaptureCommand, [Resources.smokeSilentCaptureOption, file], folder, Resources.smokeCommandLimit);
    if (result.isSuccessful) {
      this.output.write(Resources.formatSmokeScreenCaptured(file));
      return;
    }
    const reason = Resources.formatSmokeScreenNotCaptured(result.exitCode, result.text);
    this.output.write(reason);
    const summary = this.environment[Resources.githubStepSummaryVariable] ?? String.empty;
    if (summary.length > 0)
      await appendFile(summary, reason);
  }

  private async quitAsync(installed: InstalledPackage, data: string, folder: string): Promise<void> {
    const quit = await this.runCommandLineAsync(installed, Resources.smokeQuitArguments, data, folder, Resources.smokeQuitLimit + Resources.smokeCommandLimit);
    if (!quit.isSuccessful || SmokeAnswer.read(quit.output, t => t.readValue(Resources.quitOutcomeField)) !== Resources.quitOutcome)
      throw new BuildException(Resources.formatSmokeQuitOutcomeWrong(this.slug, quit.exitCode, quit.text));
  }
}
