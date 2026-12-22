/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";
import type { Writable } from "node:stream";
import timers from "node:timers/promises";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { BuildException } from "../../exceptions/build.exception.ts";
import { ProcessTimeoutException } from "../../exceptions/process-timeout.exception.ts";
import type { IRetryClock } from "../../interfaces/i-retry-clock.ts";
import type { ISystemInstall } from "../../interfaces/i-system-install.ts";
import { InstalledPackage } from "../../models/packaging/installed-package.ts";
import type { ProcessResult } from "../../models/processes/process-result.ts";
import type { ProcessRunner } from "../processes/process-runner.ts";
import { Resources } from "../../resources.ts";

export class DebianInstall implements ISystemInstall {
  private static readonly systemClock: IRetryClock = { now: () => Date.now(), pauseAsync: t => timers.setTimeout(t) };

  private readonly runner: ProcessRunner;
  private readonly folder: string;
  private readonly slug: string;
  private readonly applicationId: string;
  private readonly isManyWindows: boolean;

  public readonly packageName: string;
  public readonly installed: InstalledPackage;

  private constructor(runner: ProcessRunner, folder: string, slug: string, applicationId: string, isManyWindows: boolean, packageName: string, program: string) {
    this.runner = runner;
    this.folder = folder;
    this.slug = slug;
    this.applicationId = applicationId;
    this.isManyWindows = isManyWindows;
    this.packageName = packageName;
    this.installed = new InstalledPackage(program, program, path.posix.join(path.posix.dirname(program), Resources.packagedResourcesFolder), null);
  }

  private get installFolder(): string {
    return path.posix.dirname(this.installed.program);
  }

  private get profile(): string {
    return path.posix.join(Resources.apparmorProfilesFolder, this.slug);
  }

  public static async installAsync(runner: ProcessRunner, file: string, slug: string, installFolder: string | null, folder: string, applicationId: string,
    isManyWindows: boolean, output: Writable = process.stdout, clock: IRetryClock = DebianInstall.systemClock): Promise<DebianInstall> {
    const field = await runner.captureAsync(Resources.dpkgDebCommand, [Resources.dpkgDebFieldOption, file, Resources.debianPackageField], folder, Resources.smokeCommandLimit);
    const packageName = field.output.trim();
    if (!field.isSuccessful || packageName.length === 0)
      throw new BuildException(Resources.formatDebianPackageUnnamed(file, field.exitCode, field.text));
    const status = (await runner.captureAsync(Resources.dpkgQueryCommand, [...Resources.dpkgQueryStatusArguments, packageName], folder, Resources.smokeCommandLimit)).output.trim();
    if (status.length > 0 && status !== Resources.debianNotInstalledStatus)
      throw new BuildException(Resources.formatDebianAlreadyInstalled(packageName, status));
    const deadline = clock.now() + Resources.aptGetRetryLimit;
    await DebianInstall.prepareDependenciesAsync(runner, file, packageName, folder, output, clock, deadline);
    try {
      const commandArguments = [Resources.sudoNonInteractiveOption, Resources.aptGetCommand, ...Resources.aptGetInstallArguments, file];
      const install = await DebianInstall.runAptGetAsync(runner, commandArguments, folder, clock, deadline);
      if (!install.isSuccessful)
        throw new BuildException(Resources.formatProcessFailed(Resources.sudoCommand, commandArguments, install.exitCode, install.text));
    }
    catch (error) {
      throw await DebianInstall.removeAfterAsync(runner, packageName, folder, error);
    }
    const command = path.posix.join(Resources.linuxCommandFolder, slug);
    const link = await runner.captureAsync(Resources.readlinkCommand, [Resources.readlinkCanonicalOption, command], folder, Resources.smokeCommandLimit);
    const target = link.output.trim();
    if (!link.isSuccessful || target.length === 0)
      throw await DebianInstall.removeAfterAsync(runner, packageName, folder, new BuildException(Resources.formatDebianCommandUnresolved(command, link.exitCode, link.text)));
    const resources = path.posix.dirname(path.posix.dirname(target));
    if (!target.endsWith(`${path.posix.sep}${path.posix.join(Resources.packagedResourcesFolder, Resources.formatPackagedCommandPath(slug))}`))
      throw await DebianInstall.removeAfterAsync(runner, packageName, folder, new BuildException(Resources.formatDebianCommandNotCommandLine(command, target)));
    const program = path.posix.join(path.posix.dirname(resources), slug);
    const expected = Object.isNull(installFolder) ? Resources.debianInstallPrefix : Resources.formatDebianInstallFolder(installFolder);
    if (!path.posix.dirname(path.posix.dirname(program)).endsWith(expected))
      throw await DebianInstall.removeAfterAsync(runner, packageName, folder, new BuildException(Resources.formatDebianInstalledElsewhere(program, expected)));
    return new DebianInstall(runner, folder, slug, applicationId, isManyWindows, packageName, program);
  }

  public async verifyAsync(): Promise<string> {
    return [await this.verifySandboxHelperAsync(), await this.verifyUpdateInstallerAsync(), await this.verifyUpdatePolicyAsync(), await this.verifyProfileAsync(),
      await this.verifyPackageTypeAsync(), await this.verifyDesktopEntryAsync()]
      .join(Resources.lineSeparator);
  }

  public async removeAsync(): Promise<string> {
    await this.runner.requireAsync(Resources.sudoCommand, [Resources.sudoNonInteractiveOption, Resources.aptGetCommand, ...Resources.aptGetRemoveArguments, this.packageName],
      this.folder, Resources.installerTimeout);
    const left: string[] = [];
    for (const item of [this.installFolder, this.profile])
      if (!(await this.runAsync(Resources.testCommand, [Resources.testMissingOption, Resources.testExistsOption, item])).isSuccessful)
        left.push(item);
    if (left.length > 0)
      throw new BuildException(Resources.formatDebianRemovalLeft(this.packageName, left));
    return Resources.formatDebianRemoved(this.packageName, this.installFolder, this.profile);
  }

  private static async removeAfterAsync(runner: ProcessRunner, packageName: string, folder: string, failure: unknown): Promise<unknown> {
    try {
      await runner.captureAsync(Resources.sudoCommand, [Resources.sudoNonInteractiveOption, Resources.aptGetCommand, ...Resources.aptGetRemoveArguments, packageName], folder,
        Resources.installerTimeout);
      return failure;
    }
    catch (error) {
      return new BuildException(Resources.formatSystemInstallNotUndone(failure instanceof Error ? failure.message : String(failure), error instanceof Error ? error.message : String(error)),
        new ExceptionOptions(failure));
    }
  }

  private static async prepareDependenciesAsync(runner: ProcessRunner, file: string, packageName: string, folder: string, output: Writable, clock: IRetryClock, deadline: number): Promise<void> {
    const simulation = await runner.captureAsync(Resources.aptGetCommand, [...Resources.aptGetSimulateArguments, file], folder, Resources.smokeCommandLimit);
    const missing = simulation.output.split(Resources.lineSeparator).filter(t => t.startsWith(Resources.aptGetInstalledPrefix))
      .map(t => t.slice(Resources.aptGetInstalledPrefix.length).replace(Resources.aptGetInstalledDetails, String.empty)).filter(t => t !== packageName);
    const download = [...Resources.aptGetBounded, ...Resources.aptGetDownloadArguments, file];
    let reason = Resources.debianUnresolved;
    if (simulation.isSuccessful) {
      if (missing.length === 0) {
        output.write(Resources.formatOutputLine(Resources.debianDependenciesInstalled));
        return;
      }
      const current = await runner.captureAsync(Resources.sudoCommand, download, folder, Resources.installerTimeout);
      if (current.isSuccessful) {
        output.write(Resources.formatOutputLine(Resources.formatDebianDownloaded(missing)));
        return;
      }
      reason = Resources.formatDebianDownloadFailed(Resources.formatExitCodeProblem(current.exitCode, current.text));
    }
    output.write(Resources.formatOutputLine(Resources.formatDebianRefreshing(reason)));
    const update = await DebianInstall.runAptGetAsync(runner, [...Resources.aptGetBounded, Resources.aptGetUpdateCommand], folder, clock,
      deadline, t => Resources.formatDebianDependenciesNotUpdated(file, missing, simulation.text, t));
    if (!update.isSuccessful)
      throw new BuildException(Resources.formatDebianDependenciesMissing(file, missing, simulation.text, update.exitCode, update.text));
    const refreshed = await DebianInstall.runAptGetAsync(runner, download, folder, clock, deadline);
    if (!refreshed.isSuccessful)
      throw new BuildException(Resources.formatProcessFailed(Resources.sudoCommand, download, refreshed.exitCode, refreshed.text));
  }

  private static async runAptGetAsync(runner: ProcessRunner, commandArguments: readonly string[], folder: string, clock: IRetryClock, deadline: number,
    describe: (attempts: string) => string = t => t): Promise<ProcessResult> {
    const isSupervised = commandArguments.includes(Resources.aptGetSupervisor);
    const failures: string[] = [];
    for (;;) {
      let result: ProcessResult | ProcessTimeoutException;
      try {
        result = await runner.captureAsync(Resources.sudoCommand, commandArguments, folder, Resources.installerTimeout);
        if (isSupervised && !Object.isNull(result.exitCode) && Resources.aptGetTimeoutCodes.includes(result.exitCode))
          result = new ProcessTimeoutException(Resources.aptGetCommand, Resources.aptGetInnerTimeout, result.text);
      }
      catch (error) {
        if (!isSupervised && error instanceof ProcessTimeoutException)
          result = error;
        else if (failures.length === 0)
          throw error;
        else
          throw new BuildException(describe(Resources.formatAptGetFailedAfterRetries(commandArguments, failures, error instanceof Error ? error.message : String(error))),
            new ExceptionOptions(error));
      }
      if (result instanceof ProcessTimeoutException)
        failures.push(result.message);
      else if (result.isSuccessful || (failures.length === 0 && !Resources.aptGetFetchFailure.test(result.text)))
        return result;
      else if (Resources.aptGetFetchFailure.test(result.text))
        failures.push(Resources.formatExitCodeProblem(result.exitCode, result.text));
      else
        throw new BuildException(describe(Resources.formatAptGetFailedAfterRetries(commandArguments, failures, Resources.formatExitCodeProblem(result.exitCode, result.text))));
      if (failures.length === Resources.aptGetAttempts)
        throw new BuildException(describe(Resources.formatAptGetGaveUp(commandArguments, failures)));
      if (deadline - clock.now() < Resources.aptGetRetryPause + Resources.installerTimeout + Resources.processTreeGrace)
        throw new BuildException(describe(Resources.formatAptGetOutOfTime(commandArguments, failures)));
      await clock.pauseAsync(Resources.aptGetRetryPause);
    }
  }

  private async verifySandboxHelperAsync(): Promise<string> {
    const helper = path.posix.join(this.installFolder, Resources.chromeSandboxFile);
    const probe = await this.runAsRootAsync(Resources.bashCommand, [Resources.bashCommandOption, Resources.debianNamespaceProbe]);
    const canCreate = probe.isSuccessful;
    const expected = Resources.formatOwnerAndMode(Resources.rootUserId, canCreate ? Resources.sandboxHelperPlainMode : Resources.sandboxHelperSetuidMode);
    const status = await this.runAsync(Resources.statCommand, [Resources.statOwnerAndModeOption, helper]);
    const actual = status.output.trim();
    if (!status.isSuccessful || actual !== expected)
      throw new BuildException(Resources.formatDebianSandboxHelperWrong(helper, status.isSuccessful ? actual : status.text, expected, canCreate));
    return Resources.formatDebianSandboxHelperChecked(helper, expected, canCreate);
  }

  private async verifyUpdateInstallerAsync(): Promise<string> {
    const installer = path.posix.join(this.installed.resources, Resources.debianUpdateInstallerFile);
    const expected = Resources.formatOwnerAndMode(Resources.rootUserId, Resources.debianUpdateInstallerMode);
    const status = await this.runAsync(Resources.statCommand, [Resources.statOwnerAndModeOption, installer]);
    const actual = status.output.trim();
    if (!status.isSuccessful || actual !== expected)
      throw new BuildException(Resources.formatDebianUpdateInstallerWrong(installer, status.isSuccessful ? actual : status.text, expected));
    return Resources.formatDebianUpdateInstallerChecked(installer, expected);
  }

  private async verifyUpdatePolicyAsync(): Promise<string> {
    if (!(await this.runAsync(Resources.testCommand, [Resources.testFolderOption, Resources.polkitActionsFolder])).isSuccessful)
      return Resources.formatDebianUpdatePolicySkipped(Resources.polkitActionsFolder);
    const installer = path.posix.join(this.installed.resources, Resources.debianUpdateInstallerFile);
    const policy = Resources.formatDebianUpdatePolicyFile(this.applicationId);
    if (!(await this.runAsync(Resources.grepCommand, [...Resources.grepWholeLineOptions, Resources.formatDebianUpdateExecPath(installer), policy])).isSuccessful)
      throw new BuildException(Resources.formatDebianUpdatePolicyWrong(policy, installer));
    return Resources.formatDebianUpdatePolicyChecked(policy, installer);
  }

  private async verifyProfileAsync(): Promise<string> {
    const source = path.posix.join(this.installed.resources, Resources.apparmorProfileFile);
    const isEnabled = (await this.runAsRootAsync(Resources.apparmorStatusCommand, [Resources.apparmorEnabledOption])).isSuccessful;
    const isSupported = isEnabled && (await this.runAsRootAsync(Resources.apparmorParserCommand, [...Resources.apparmorDryRunOptions, source])).isSuccessful;
    if (!isSupported) {
      if (!(await this.runAsync(Resources.testCommand, [Resources.testMissingOption, Resources.testExistsOption, this.profile])).isSuccessful)
        throw new BuildException(Resources.formatDebianProfileUnexpected(this.profile, isEnabled));
      return Resources.formatDebianProfileSkipped(this.profile, isEnabled);
    }
    if (!(await this.runAsync(Resources.cmpCommand, [Resources.cmpSilentOption, source, this.profile])).isSuccessful)
      throw new BuildException(Resources.formatDebianProfileNotCopied(this.profile, source));
    const loaded = await this.runAsRootAsync(Resources.grepCommand, [...Resources.grepWholeLineOptions, Resources.formatLoadedProfile(this.slug), Resources.apparmorLoadedProfiles]);
    if (!loaded.isSuccessful)
      throw new BuildException(Resources.formatDebianProfileNotLoaded(this.slug, Resources.apparmorLoadedProfiles));
    return Resources.formatDebianProfileInstalled(this.profile);
  }

  private async verifyPackageTypeAsync(): Promise<string> {
    const file = path.posix.join(this.installed.resources, Resources.packageTypeFile);
    if (!(await this.runAsync(Resources.grepCommand, [...Resources.grepWholeLineOptions, Resources.debianPackageTarget, file])).isSuccessful)
      throw new BuildException(Resources.formatDebianPackageTypeMissing(file));
    return Resources.formatDebianPackageTypeChecked(file);
  }

  private async verifyDesktopEntryAsync(): Promise<string> {
    const file = path.posix.join(Resources.linuxApplicationsFolder, `${this.applicationId}${Resources.desktopFileExtension}`);
    const lines = [Resources.formatDesktopActionsLine(Resources.linuxNewWindowAction),
      Resources.formatDesktopExecLine(Resources.formatDesktopExec(Resources.formatDesktopProgram(this.installed.program), Resources.linuxNewWindowSwitch))];
    for (const line of lines)
      if ((await this.runAsync(Resources.grepCommand, [...Resources.grepWholeLineOptions, line, file])).isSuccessful !== this.isManyWindows)
        throw new BuildException(Resources.formatDebianDesktopEntryWrong(file, line, this.isManyWindows));
    return Resources.formatDebianDesktopEntryChecked(file, this.isManyWindows);
  }

  private runAsRootAsync(command: string, commandArguments: readonly string[]): Promise<ProcessResult> {
    return this.runAsync(Resources.sudoCommand, [Resources.sudoNonInteractiveOption, command, ...commandArguments]);
  }

  private runAsync(command: string, commandArguments: readonly string[]): Promise<ProcessResult> {
    return this.runner.captureAsync(command, commandArguments, this.folder, Resources.smokeCommandLimit);
  }
}
