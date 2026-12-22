/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { PassThrough } from "node:stream";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { ProcessTimeoutException } from "../../../src/exceptions/process-timeout.exception.js";
import { ProcessResult } from "../../../src/models/processes/process-result.js";
import { Resources } from "../../../src/resources.js";
import { DebianInstall } from "../../../src/services/packaging/debian-install.js";
import { PausedClockFixture } from "../../fixtures/paused-clock.fixture.js";
import { RetryClockFixture } from "../../fixtures/retry-clock.fixture.js";
import { ScriptedRunnerFixture } from "../../fixtures/scripted-runner.fixture.js";

@TestClass
export class DebianInstallTests {
  private static readonly FILE: string = "/work/out/Sample App-1.2.3-linux-x64.deb";
  private static readonly FOLDER: string = "/work";
  private static readonly SLUG: string = "sample-app";
  private static readonly PROGRAM: string = "/opt/Sample App/sample-app";
  private static readonly COMMAND: string = "/opt/Sample App/resources/bin/sample-app";
  private static readonly HELPER: string = "/opt/Sample App/chrome-sandbox";
  private static readonly SOURCE: string = "/opt/Sample App/resources/apparmor-profile";
  private static readonly PROFILE: string = "/etc/apparmor.d/sample-app";
  private static readonly FIELD: string = `dpkg-deb --field ${DebianInstallTests.FILE} Package`;
  private static readonly SIMULATED: string = "NOTE: This is only a simulation!\nInst libnotify4 (0.8.3-1build2 Ubuntu:24.04/noble [amd64])\nInst libxss1 (1:1.2.3-1build3 Ubuntu:24.04/noble [amd64])\n"
    + "Inst sample-app (1.2.3 local-deb [amd64])\nConf libnotify4 (0.8.3-1build2 Ubuntu:24.04/noble [amd64])\n";
  private static readonly QUERY: string = "dpkg-query --show --showformat=${db:Status-Status} sample-app";
  private static readonly SIMULATE: string = `apt-get --simulate install --yes ${DebianInstallTests.FILE}`;
  private static readonly BOUNDED: string = "sudo --non-interactive timeout --foreground --kill-after=5s 110s apt-get";
  private static readonly UPDATE: string = `${DebianInstallTests.BOUNDED} update`;
  private static readonly DOWNLOAD: string = `${DebianInstallTests.BOUNDED} -o DPkg::Lock::Timeout=60 install --yes --download-only ${DebianInstallTests.FILE}`;
  private static readonly INSTALL: string = `sudo --non-interactive apt-get -o DPkg::Lock::Timeout=60 install --yes ${DebianInstallTests.FILE}`;
  private static readonly LINK: string = "readlink --canonicalize-existing /usr/bin/sample-app";
  private static readonly PROBE: string = `sudo --non-interactive bash -c ${Resources.debianNamespaceProbe}`;
  private static readonly STAT: string = `stat --format=%u:%a ${DebianInstallTests.HELPER}`;
  private static readonly UPDATE_INSTALLER: string = "/opt/Sample App/resources/linux-update-install";
  private static readonly UPDATE_STAT: string = `stat --format=%u:%a ${DebianInstallTests.UPDATE_INSTALLER}`;
  private static readonly APPLICATION_ID: string = "com.example.Sample_App";
  private static readonly ACTIONS: string = "test -d /usr/share/polkit-1/actions";
  private static readonly POLICY_FILE: string = "/usr/share/polkit-1/actions/com.example.sample-app.update.policy";
  private static readonly POLICY: string = "grep --quiet --fixed-strings --line-regexp " +
    `    <annotate key="org.freedesktop.policykit.exec.path">${DebianInstallTests.UPDATE_INSTALLER}</annotate> ${DebianInstallTests.POLICY_FILE}`;
  private static readonly ENABLED: string = "sudo --non-interactive apparmor_status --enabled";
  private static readonly PARSE: string = `sudo --non-interactive apparmor_parser --skip-kernel-load --debug ${DebianInstallTests.SOURCE}`;
  private static readonly PROFILE_MISSING: string = `test ! -e ${DebianInstallTests.PROFILE}`;
  private static readonly FOLDER_MISSING: string = "test ! -e /opt/Sample App";
  private static readonly COMPARE: string = `cmp --silent ${DebianInstallTests.SOURCE} ${DebianInstallTests.PROFILE}`;
  private static readonly LOADED: string = "sudo --non-interactive grep --quiet --fixed-strings --line-regexp sample-app (unconfined) /sys/kernel/security/apparmor/profiles";
  private static readonly TYPE: string = "/opt/Sample App/resources/package-type";
  private static readonly TYPED: string = `grep --quiet --fixed-strings --line-regexp deb ${DebianInstallTests.TYPE}`;
  private static readonly DESKTOP: string = "/usr/share/applications/com.example.Sample_App.desktop";
  private static readonly ACTIONS_LINE: string = "Actions=new-window;";
  private static readonly EXEC_LINE: string = "Exec=\"/opt/Sample App/sample-app\" --new-window";
  private static readonly HAS_ACTIONS: string = `grep --quiet --fixed-strings --line-regexp ${DebianInstallTests.ACTIONS_LINE} ${DebianInstallTests.DESKTOP}`;
  private static readonly HAS_EXEC: string = `grep --quiet --fixed-strings --line-regexp ${DebianInstallTests.EXEC_LINE} ${DebianInstallTests.DESKTOP}`;
  private static readonly REMOVE: string = "sudo --non-interactive apt-get -o DPkg::Lock::Timeout=60 remove --yes sample-app";
  private static readonly FAILURE: ProcessResult = new ProcessResult(1, String.empty, "refused");
  private static readonly STALLED: string = "Ign:2 http://azure.archive.ubuntu.com/ubuntu noble InRelease";
  private static readonly EXPIRED: ProcessResult = new ProcessResult(124, DebianInstallTests.STALLED, String.empty);
  private static readonly EXPIRED_MESSAGE: string = new ProcessTimeoutException("apt-get", 110_000, DebianInstallTests.STALLED).message;
  private static readonly UNFETCHED: ProcessResult = new ProcessResult(100, "Get:1 http://azure.archive.ubuntu.com/ubuntu noble/main amd64 libxss1 [8 kB]\n",
    "E: Failed to fetch http://azure.archive.ubuntu.com/ubuntu/pool/main/libx/libxss/libxss1_1.2.3-1build3_amd64.deb  Connection timed out\n");

  @TestMethod
  public async installsThePackageAndFindsItsProgramThroughItsCommandAsync(): Promise<void> {
    const runner = DebianInstallTests.createRunner(new Map());

    const install = await DebianInstall.installAsync(runner, DebianInstallTests.FILE, DebianInstallTests.SLUG, null, DebianInstallTests.FOLDER, DebianInstallTests.APPLICATION_ID, true);

    Assert.areEqual("sample-app", install.packageName);
    Assert.areEqual(DebianInstallTests.PROGRAM, install.installed.program);
    Assert.areEqual(DebianInstallTests.PROGRAM, install.installed.mainProcess);
    Assert.isNull(install.installed.command);
    Assert.areEqual("/opt/Sample App/resources", install.installed.resources);
    Assert.areEqual([DebianInstallTests.FIELD, DebianInstallTests.QUERY, DebianInstallTests.SIMULATE, DebianInstallTests.INSTALL, DebianInstallTests.LINK].join("\n"), runner.captured.join("\n"));
    Assert.isTrue(runner.folders.every(folder => folder === DebianInstallTests.FOLDER));
  }

  @TestMethod
  public async findsTheProgramInAFolderOfItsOwnInTheInstallFolderAsync(): Promise<void> {
    const program = "/opt/Sample Makers/Sample App/sample-app";
    const runner = DebianInstallTests.createRunner(new Map([[DebianInstallTests.LINK, new ProcessResult(0, "/opt/Sample Makers/Sample App/resources/bin/sample-app\n", String.empty)]]));

    const install = await DebianInstall.installAsync(runner, DebianInstallTests.FILE, DebianInstallTests.SLUG, "Sample Makers", DebianInstallTests.FOLDER, DebianInstallTests.APPLICATION_ID, true);

    Assert.areEqual(`${program}|/opt/Sample Makers/Sample App/resources`, `${install.installed.program}|${install.installed.resources}`);
  }

  @TestMethod
  public async removesAndRefusesAPackageThatInstalledOutsideItsFolderAsync(): Promise<void> {
    const runner = DebianInstallTests.createRunner(new Map());
    const nested = DebianInstallTests.createRunner(new Map([[DebianInstallTests.LINK, new ProcessResult(0, "/opt/Sample Makers/Sample App/resources/bin/sample-app\n", String.empty)]]));

    const outside = await Assert.throwsAsync(() => DebianInstall.installAsync(runner, DebianInstallTests.FILE, DebianInstallTests.SLUG, "Sample Makers", DebianInstallTests.FOLDER, DebianInstallTests.APPLICATION_ID, true),
      BuildException);
    const unexpected = await Assert.throwsAsync(() => DebianInstall.installAsync(nested, DebianInstallTests.FILE, DebianInstallTests.SLUG, null, DebianInstallTests.FOLDER, DebianInstallTests.APPLICATION_ID, true),
      BuildException);

    Assert.areEqual(`The Debian package installed its program at ${DebianInstallTests.PROGRAM}, outside a folder of its own in /opt/Sample Makers.`, outside.message);
    Assert.areEqual("The Debian package installed its program at /opt/Sample Makers/Sample App/sample-app, outside a folder of its own in /opt.", unexpected.message);
    Assert.areEqual(DebianInstallTests.REMOVE, runner.captured.at(-1));
  }

  @TestMethod
  public async removesAndRefusesAPackageWhoseCommandIsTheAppsProgramAsync(): Promise<void> {
    const program = DebianInstallTests.createRunner(new Map([[DebianInstallTests.LINK, new ProcessResult(0, `${DebianInstallTests.PROGRAM}\n`, String.empty)]]));
    const lookalike = DebianInstallTests.createRunner(new Map([[DebianInstallTests.LINK, new ProcessResult(0, "/opt/Sample App/myresources/bin/sample-app\n", String.empty)]]));

    const refusal = await Assert.throwsAsync(() => DebianInstall.installAsync(program, DebianInstallTests.FILE, DebianInstallTests.SLUG, null, DebianInstallTests.FOLDER, DebianInstallTests.APPLICATION_ID, true), BuildException);
    const misplaced = await Assert.throwsAsync(() => DebianInstall.installAsync(lookalike, DebianInstallTests.FILE, DebianInstallTests.SLUG, null, DebianInstallTests.FOLDER, DebianInstallTests.APPLICATION_ID, true),
      BuildException);

    Assert.areEqual("The Debian package's command /usr/bin/sample-app leads to /opt/Sample App/sample-app, not to the command line in its resources' bin folder, so it would start the app.",
      refusal.message);
    Assert.areEqual(Resources.formatDebianCommandNotCommandLine("/usr/bin/sample-app", "/opt/Sample App/myresources/bin/sample-app"), misplaced.message);
    Assert.areEqual([DebianInstallTests.FIELD, DebianInstallTests.QUERY, DebianInstallTests.SIMULATE, DebianInstallTests.INSTALL, DebianInstallTests.LINK, DebianInstallTests.REMOVE].join("\n"),
      program.captured.join("\n"));
  }

  @TestMethod
  public async refusesAPackageWithoutANameAsync(): Promise<void> {
    const failed = DebianInstallTests.createRunner(new Map([[DebianInstallTests.FIELD, DebianInstallTests.FAILURE]]));
    const empty = DebianInstallTests.createRunner(new Map([[DebianInstallTests.FIELD, new ProcessResult(0, " \n", String.empty)]]));

    const failure = await Assert.throwsAsync(() => DebianInstall.installAsync(failed, DebianInstallTests.FILE, DebianInstallTests.SLUG, null, DebianInstallTests.FOLDER, DebianInstallTests.APPLICATION_ID, true), BuildException);
    const blank = await Assert.throwsAsync(() => DebianInstall.installAsync(empty, DebianInstallTests.FILE, DebianInstallTests.SLUG, null, DebianInstallTests.FOLDER, DebianInstallTests.APPLICATION_ID, true), BuildException);

    Assert.areEqual(Resources.formatDebianPackageUnnamed(DebianInstallTests.FILE, 1, "refused"), failure.message);
    Assert.areEqual(Resources.formatDebianPackageUnnamed(DebianInstallTests.FILE, 0, String.empty), blank.message);
    Assert.areEqual(DebianInstallTests.FIELD, failed.captured.join("\n"));
  }

  @TestMethod
  public async removesAndReportsAnInstallThatFailsAsync(): Promise<void> {
    const runner = DebianInstallTests.createRunner(new Map([[DebianInstallTests.INSTALL, DebianInstallTests.FAILURE]]));

    const error = await Assert.throwsAsync(() => DebianInstall.installAsync(runner, DebianInstallTests.FILE, DebianInstallTests.SLUG, null, DebianInstallTests.FOLDER, DebianInstallTests.APPLICATION_ID, true), BuildException);

    Assert.areEqual(Resources.formatProcessFailed("sudo", [Resources.sudoNonInteractiveOption, Resources.aptGetCommand, ...Resources.aptGetInstallArguments, DebianInstallTests.FILE], 1, "refused"),
      error.message);
    Assert.areEqual([DebianInstallTests.FIELD, DebianInstallTests.QUERY, DebianInstallTests.SIMULATE, DebianInstallTests.INSTALL, DebianInstallTests.REMOVE].join("\n"), runner.captured.join("\n"));
  }

  @TestMethod
  public async keepsTheInstallsFailureWhenTheRemovalAfterItFailsTooAsync(): Promise<void> {
    const runner = new ScriptedRunnerFixture((command, commandArguments) => {
      const line = ScriptedRunnerFixture.format(command, commandArguments);
      if (line === DebianInstallTests.FIELD)
        return new ProcessResult(0, "sample-app\n", String.empty);
      if (line === DebianInstallTests.INSTALL)
        return DebianInstallTests.FAILURE;
      return line === DebianInstallTests.REMOVE ? Promise.reject(new Error("apt-get remove stalled.")) : ScriptedRunnerFixture.SUCCESS;
    });

    const error = await Assert.throwsAsync(() => DebianInstall.installAsync(runner, DebianInstallTests.FILE, DebianInstallTests.SLUG, null, DebianInstallTests.FOLDER, DebianInstallTests.APPLICATION_ID, true), BuildException);

    Assert.areEqual(Resources.formatSystemInstallNotUndone(
      Resources.formatProcessFailed("sudo", [Resources.sudoNonInteractiveOption, Resources.aptGetCommand, ...Resources.aptGetInstallArguments, DebianInstallTests.FILE], 1, "refused"),
      "apt-get remove stalled."), error.message);
    Assert.areEqual(DebianInstallTests.REMOVE, runner.captured.at(-1));
  }

  @TestMethod
  public async keepsAnInstallsFailureThatIsNoErrorAsTextWhenTheRemovalFailsTooAsync(): Promise<void> {
    const runner = new ScriptedRunnerFixture((command, commandArguments) => {
      const line = ScriptedRunnerFixture.format(command, commandArguments);
      if (line === DebianInstallTests.FIELD)
        return new ProcessResult(0, "sample-app\n", String.empty);
      if (line === DebianInstallTests.INSTALL)
        return Promise.reject("apt-get install stalled.");
      return line === DebianInstallTests.REMOVE ? Promise.reject("apt-get remove stalled.") : ScriptedRunnerFixture.SUCCESS;
    });

    const error = await Assert.throwsAsync(() => DebianInstall.installAsync(runner, DebianInstallTests.FILE, DebianInstallTests.SLUG, null, DebianInstallTests.FOLDER, DebianInstallTests.APPLICATION_ID, true), BuildException);

    Assert.areEqual(Resources.formatSystemInstallNotUndone("apt-get install stalled.", "apt-get remove stalled."), error.message);
    Assert.areEqual("apt-get install stalled.", error.cause);
  }

  @TestMethod
  @TestData("installed")
  @TestData("half-configured")
  @TestData("config-files")
  public async refusesAPackageThisMachineAlreadyHoldsBeforeInstallingItAsync(status: string): Promise<void> {
    const runner = DebianInstallTests.createRunner(new Map([[DebianInstallTests.QUERY, new ProcessResult(0, `${status}\n`, String.empty)]]));

    const error = await Assert.throwsAsync(() => DebianInstall.installAsync(runner, DebianInstallTests.FILE, DebianInstallTests.SLUG, null, DebianInstallTests.FOLDER, DebianInstallTests.APPLICATION_ID, true), BuildException);

    Assert.areEqual(Resources.formatDebianAlreadyInstalled("sample-app", status), error.message);
    Assert.areEqual([DebianInstallTests.FIELD, DebianInstallTests.QUERY].join("\n"), runner.captured.join("\n"));
  }

  @TestMethod
  public async installsAPackageThisMachineKnowsButDoesNotHoldAsync(): Promise<void> {
    const runner = DebianInstallTests.createRunner(new Map([[DebianInstallTests.QUERY, new ProcessResult(0, "not-installed\n", String.empty)]]));

    const install = await DebianInstall.installAsync(runner, DebianInstallTests.FILE, DebianInstallTests.SLUG, null, DebianInstallTests.FOLDER, DebianInstallTests.APPLICATION_ID, true);

    Assert.areEqual(DebianInstallTests.PROGRAM, install.installed.program);
  }

  @TestMethod
  public async downloadsOnlyMissingDependenciesWithTheCurrentIndexesAsync(): Promise<void> {
    const lacking = DebianInstallTests.createRunner(new Map([[DebianInstallTests.SIMULATE, new ProcessResult(0, DebianInstallTests.SIMULATED, String.empty)]]));
    const complete = DebianInstallTests.createRunner(new Map([[DebianInstallTests.SIMULATE, new ProcessResult(0, "Inst sample-app (1.2.3 local-deb [amd64])\n", String.empty)]]));

    const output = new PassThrough();
    await DebianInstallTests.installAsync(lacking, true, new RetryClockFixture(), output);
    Assert.isTrue(String(output.read()).includes("current indexes: libnotify4, libxss1"));
    await DebianInstallTests.installAsync(complete);

    Assert.areEqual([DebianInstallTests.FIELD, DebianInstallTests.QUERY, DebianInstallTests.SIMULATE, DebianInstallTests.DOWNLOAD, DebianInstallTests.INSTALL, DebianInstallTests.LINK].join("\n"), lacking.captured.join("\n"));
    Assert.areEqual([DebianInstallTests.FIELD, DebianInstallTests.QUERY, DebianInstallTests.SIMULATE, DebianInstallTests.INSTALL, DebianInstallTests.LINK].join("\n"), complete.captured.join("\n"));
  }

  @TestMethod
  public async updatesThePackageListsWhenTheSimulationCannotResolveTheDependenciesAsync(): Promise<void> {
    const runner = DebianInstallTests.createRunner(new Map([[DebianInstallTests.SIMULATE, DebianInstallTests.FAILURE]]));

    await DebianInstallTests.installAsync(runner);

    Assert.areEqual([DebianInstallTests.FIELD, DebianInstallTests.QUERY, DebianInstallTests.SIMULATE, DebianInstallTests.UPDATE, DebianInstallTests.DOWNLOAD, DebianInstallTests.INSTALL, DebianInstallTests.LINK].join("\n"), runner.captured.join("\n"));
  }

  @TestMethod
  public async refreshesAfterAStaleDownloadBeforeInstallingTheLocalPackageAsync(): Promise<void> {
    const output = new PassThrough();
    const runner = DebianInstallTests.createRunner(new Map([[DebianInstallTests.SIMULATE, new ProcessResult(0, DebianInstallTests.SIMULATED, String.empty)]]),
      new Map([[DebianInstallTests.DOWNLOAD, [DebianInstallTests.UNFETCHED, ScriptedRunnerFixture.SUCCESS]]]));

    await DebianInstallTests.installAsync(runner, true, new RetryClockFixture(), output);

    Assert.areEqual([DebianInstallTests.DOWNLOAD, DebianInstallTests.UPDATE, DebianInstallTests.DOWNLOAD, DebianInstallTests.INSTALL, DebianInstallTests.LINK].join("\n"),
      runner.captured.slice(3).join("\n"));
    Assert.isTrue(String(output.read()).includes("refreshing the indexes because the download with the current indexes failed"));
  }

  @TestMethod
  @TestData(100)
  @TestData(124)
  @TestData(137)
  public async downloadsAgainAfterARefreshWhenTheMirrorFailsOrTheSupervisorStopsAptAsync(exitCode: number): Promise<void> {
    const clock = new RetryClockFixture();
    const failure = exitCode === 100 ? DebianInstallTests.UNFETCHED : new ProcessResult(exitCode, DebianInstallTests.STALLED, String.empty);
    const runner = DebianInstallTests.createRunner(new Map([[DebianInstallTests.SIMULATE, DebianInstallTests.FAILURE]]),
      new Map([[DebianInstallTests.DOWNLOAD, [failure, ScriptedRunnerFixture.SUCCESS]]]), clock);

    await DebianInstallTests.installAsync(runner, true, clock);

    Assert.areEqual([DebianInstallTests.UPDATE, DebianInstallTests.DOWNLOAD, DebianInstallTests.DOWNLOAD, DebianInstallTests.INSTALL, DebianInstallTests.LINK].join("\n"),
      runner.captured.slice(3).join("\n"));
    Assert.areEqual("15000", clock.pauses.join(" "));
  }

  @TestMethod
  public async stopsAfterThreeFailedDownloadsWithRefreshedIndexesAsync(): Promise<void> {
    const clock = new RetryClockFixture();
    const runner = DebianInstallTests.createRunner(new Map([[DebianInstallTests.SIMULATE, DebianInstallTests.FAILURE],
      [DebianInstallTests.DOWNLOAD, DebianInstallTests.UNFETCHED]]));

    const error = await Assert.throwsAsync(() => DebianInstallTests.installAsync(runner, true, clock), BuildException);

    Assert.isTrue(error.message.includes("in all 3 attempts"), error.message);
    Assert.areEqual([DebianInstallTests.UPDATE, DebianInstallTests.DOWNLOAD, DebianInstallTests.DOWNLOAD, DebianInstallTests.DOWNLOAD].join("\n"),
      runner.captured.slice(3).join("\n"));
    Assert.areEqual("15000 15000", clock.pauses.join(" "));
  }

  @TestMethod
  public async startsNoSecondDownloadIfTheOuterTimeoutCannotConfirmExitAsync(): Promise<void> {
    const runner = DebianInstallTests.createRunner(new Map([[DebianInstallTests.SIMULATE, DebianInstallTests.FAILURE]]),
      new Map([[DebianInstallTests.DOWNLOAD, [DebianInstallTests.createTimeout()]]]));

    await Assert.throwsAsync(() => DebianInstallTests.installAsync(runner), ProcessTimeoutException);

    Assert.areEqual([DebianInstallTests.UPDATE, DebianInstallTests.DOWNLOAD].join("\n"), runner.captured.slice(3).join("\n"));
  }

  @TestMethod
  public async refusesAnUnavailableDependencyEvenAfterRefreshingAsync(): Promise<void> {
    const runner = DebianInstallTests.createRunner(new Map([[DebianInstallTests.SIMULATE, DebianInstallTests.FAILURE],
      [DebianInstallTests.DOWNLOAD, new ProcessResult(100, String.empty, "Unmet dependencies: libmissing")]]));

    const error = await Assert.throwsAsync(() => DebianInstallTests.installAsync(runner), BuildException);

    Assert.isTrue(error.message.includes("Unmet dependencies: libmissing"), error.message);
    Assert.areEqual([DebianInstallTests.UPDATE, DebianInstallTests.DOWNLOAD].join("\n"), runner.captured.slice(3).join("\n"));
  }

  @TestMethod
  public async startsNoSecondRefreshIfTheOuterTimeoutCannotConfirmExitAsync(): Promise<void> {
    const runner = DebianInstallTests.createRunner(new Map([[DebianInstallTests.SIMULATE, DebianInstallTests.FAILURE]]),
      new Map([[DebianInstallTests.UPDATE, [DebianInstallTests.createTimeout()]]]));

    await Assert.throwsAsync(() => DebianInstallTests.installAsync(runner), ProcessTimeoutException);

    Assert.areEqual(DebianInstallTests.UPDATE, runner.captured.slice(3).join("\n"));
  }

  @TestMethod
  public async failsNamingTheMissingDependenciesWhenThePackageListsCannotBeUpdatedAsync(): Promise<void> {
    const refused = new ProcessResult(1, String.empty, "sudo: a password is required");
    const lacking = DebianInstallTests.createRunner(new Map([
      [DebianInstallTests.SIMULATE, new ProcessResult(0, DebianInstallTests.SIMULATED, String.empty)],
      [DebianInstallTests.DOWNLOAD, DebianInstallTests.UNFETCHED],
      [DebianInstallTests.UPDATE, refused]
    ]));
    const unresolved = DebianInstallTests.createRunner(new Map([[DebianInstallTests.SIMULATE, DebianInstallTests.FAILURE], [DebianInstallTests.UPDATE, refused]]));

    const missing = await Assert.throwsAsync(() => DebianInstallTests.installAsync(lacking), BuildException);
    const unknown = await Assert.throwsAsync(() => DebianInstallTests.installAsync(unresolved), BuildException);

    Assert.areEqual(Resources.formatDebianDependenciesMissing(DebianInstallTests.FILE, ["libnotify4", "libxss1"], DebianInstallTests.SIMULATED, 1, "sudo: a password is required"),
      missing.message);
    Assert.isTrue(missing.message.includes("needs libnotify4, libxss1, which this runner lacks"), missing.message);
    Assert.areEqual(Resources.formatDebianDependenciesMissing(DebianInstallTests.FILE, [], "refused", 1, "sudo: a password is required"), unknown.message);
    Assert.isTrue(unknown.message.includes("could not resolve here: refused"), unknown.message);
    Assert.areEqual([DebianInstallTests.FIELD, DebianInstallTests.QUERY, DebianInstallTests.SIMULATE, DebianInstallTests.DOWNLOAD, DebianInstallTests.UPDATE].join("\n"), lacking.captured.join("\n"));
  }

  @TestMethod
  @TestData(124)
  @TestData(137)
  public async updatesThePackageListsAgainAfterAnAttemptThatTimesOutAsync(exitCode: number): Promise<void> {
    const clock = new RetryClockFixture();
    const runner = DebianInstallTests.createRunner(new Map([[DebianInstallTests.SIMULATE, DebianInstallTests.FAILURE]]),
      new Map([[DebianInstallTests.UPDATE, [new ProcessResult(exitCode, DebianInstallTests.STALLED, String.empty), ScriptedRunnerFixture.SUCCESS]]]), clock);

    await DebianInstallTests.installAsync(runner, true, clock);

    Assert.areEqual([DebianInstallTests.FIELD, DebianInstallTests.QUERY, DebianInstallTests.SIMULATE, DebianInstallTests.UPDATE, DebianInstallTests.UPDATE, DebianInstallTests.DOWNLOAD, DebianInstallTests.INSTALL,
      DebianInstallTests.LINK].join("\n"), runner.captured.join("\n"));
    Assert.areEqual("15000", clock.pauses.join(" "));
  }

  @TestMethod
  public async installsAgainAfterAnAttemptThatCouldNotFetchAPackageAsync(): Promise<void> {
    const clock = new RetryClockFixture();
    const runner = DebianInstallTests.createRunner(new Map(), new Map([[DebianInstallTests.INSTALL, [DebianInstallTests.UNFETCHED, ScriptedRunnerFixture.SUCCESS]]]), clock);

    await DebianInstallTests.installAsync(runner, true, clock);

    Assert.areEqual([DebianInstallTests.FIELD, DebianInstallTests.QUERY, DebianInstallTests.SIMULATE, DebianInstallTests.INSTALL, DebianInstallTests.INSTALL, DebianInstallTests.LINK].join("\n"),
      runner.captured.join("\n"));
    Assert.areEqual("15000", clock.pauses.join(" "));
  }

  @TestMethod
  public async givesUpAfterThreeFailedAttemptsAndReportsEachOfThemAsync(): Promise<void> {
    const updateClock = new RetryClockFixture();
    const installClock = new RetryClockFixture();
    const update = DebianInstallTests.createRunner(new Map([[DebianInstallTests.SIMULATE, DebianInstallTests.FAILURE]]),
      new Map([[DebianInstallTests.UPDATE, [DebianInstallTests.EXPIRED, DebianInstallTests.UNFETCHED, DebianInstallTests.EXPIRED]]]), updateClock);
    const install = DebianInstallTests.createRunner(new Map([[DebianInstallTests.INSTALL, DebianInstallTests.UNFETCHED]]), new Map(), installClock);

    const updateError = await Assert.throwsAsync(() => DebianInstallTests.installAsync(update, true, updateClock), BuildException);
    const installError = await Assert.throwsAsync(() => DebianInstallTests.installAsync(install, true, installClock), BuildException);

    const timedOut = DebianInstallTests.EXPIRED_MESSAGE;
    const unfetched = Resources.formatExitCodeProblem(100, DebianInstallTests.UNFETCHED.text);
    Assert.areEqual(Resources.formatDebianDependenciesNotUpdated(DebianInstallTests.FILE, [], "refused", `${DebianInstallTests.UPDATE} timed out or could not fetch from the package archive in all 3 attempts:`
      + `\nAttempt 1: ${timedOut}\nAttempt 2: ${unfetched}\nAttempt 3: ${timedOut}`), updateError.message);
    Assert.isTrue(updateError.message.includes(DebianInstallTests.STALLED), updateError.message);
    Assert.areEqual([DebianInstallTests.FIELD, DebianInstallTests.QUERY, DebianInstallTests.SIMULATE, DebianInstallTests.UPDATE, DebianInstallTests.UPDATE, DebianInstallTests.UPDATE].join("\n"),
      update.captured.join("\n"));
    Assert.areEqual("15000 15000", updateClock.pauses.join(" "));
    Assert.areEqual(Resources.formatAptGetGaveUp([Resources.sudoNonInteractiveOption, Resources.aptGetCommand, ...Resources.aptGetInstallArguments, DebianInstallTests.FILE],
      [unfetched, unfetched, unfetched]), installError.message);
    Assert.areEqual([DebianInstallTests.FIELD, DebianInstallTests.QUERY, DebianInstallTests.SIMULATE, DebianInstallTests.INSTALL, DebianInstallTests.INSTALL, DebianInstallTests.INSTALL,
      DebianInstallTests.REMOVE].join("\n"), install.captured.join("\n"));
    Assert.areEqual("15000 15000", installClock.pauses.join(" "));
  }

  @TestMethod
  public async keepsTheEarlierAttemptsWhenALaterOneFailsForAnotherReasonAsync(): Promise<void> {
    const interrupted = new ProcessResult(100, String.empty, "E: dpkg was interrupted, you must manually run 'sudo dpkg --configure -a' to correct the problem.\n");
    const unstarted = new BuildException("sudo could not start");
    const update = DebianInstallTests.createRunner(new Map([[DebianInstallTests.SIMULATE, new ProcessResult(0, DebianInstallTests.SIMULATED, String.empty)],
      [DebianInstallTests.DOWNLOAD, DebianInstallTests.UNFETCHED]]),
      new Map([[DebianInstallTests.UPDATE, [DebianInstallTests.EXPIRED, DebianInstallTests.FAILURE]]]));
    const install = DebianInstallTests.createRunner(new Map(), new Map([[DebianInstallTests.INSTALL, [DebianInstallTests.createTimeout(), interrupted]]]));
    const thrown = DebianInstallTests.createRunner(new Map([[DebianInstallTests.SIMULATE, DebianInstallTests.FAILURE]]),
      new Map([[DebianInstallTests.UPDATE, [DebianInstallTests.UNFETCHED, unstarted]]]));

    const updateError = await Assert.throwsAsync(() => DebianInstallTests.installAsync(update), BuildException);
    const installError = await Assert.throwsAsync(() => DebianInstallTests.installAsync(install), BuildException);
    const thrownError = await Assert.throwsAsync(() => DebianInstallTests.installAsync(thrown), BuildException);

    const timedOut = DebianInstallTests.EXPIRED_MESSAGE;
    Assert.areEqual(`${DebianInstallTests.FILE} needs libnotify4, libxss1, which this runner lacks, and sudo --non-interactive apt-get update could not run to find them. `
      + "The Debian package's smoke needs the runner's user to run apt-get as root without a password, as it installs and removes the package with sudo.\n"
      + `${DebianInstallTests.UPDATE} timed out or could not fetch from the package archive, then failed otherwise:\nAttempt 1: ${timedOut}\n`
      + "Attempt 2: exit code 1: refused", updateError.message);
    Assert.areEqual(`sudo --non-interactive apt-get -o DPkg::Lock::Timeout=60 install --yes ${DebianInstallTests.FILE} timed out or could not fetch from the package archive, `
      + `then failed otherwise:\nAttempt 1: ${DebianInstallTests.createTimeout().message}\nAttempt 2: exit code 100: E: dpkg was interrupted, you must manually run 'sudo dpkg --configure -a' to correct the problem.`,
      installError.message);
    Assert.areEqual(DebianInstallTests.REMOVE, install.captured.at(-1));
    Assert.areEqual(Resources.formatDebianDependenciesNotUpdated(DebianInstallTests.FILE, [], "refused", `${DebianInstallTests.UPDATE} timed out or could not fetch from the package archive, then failed otherwise:`
      + `\nAttempt 1: ${Resources.formatExitCodeProblem(100, DebianInstallTests.UNFETCHED.text)}\nAttempt 2: sudo could not start`), thrownError.message);
    Assert.areEqual<unknown>(unstarted, thrownError.cause);
  }

  @TestMethod
  public async keepsTheEarlierAttemptsWhenALaterOneThrowsSomethingOtherThanAnErrorAsync(): Promise<void> {
    let installs = 0;
    const runner = new ScriptedRunnerFixture((command, commandArguments) => {
      const line = ScriptedRunnerFixture.format(command, commandArguments);
      if (line === DebianInstallTests.FIELD)
        return new ProcessResult(0, "sample-app\n", String.empty);
      if (line === DebianInstallTests.INSTALL)
        return Promise.reject(installs++ === 0 ? DebianInstallTests.createTimeout() : "apt-get install stalled.");
      return ScriptedRunnerFixture.SUCCESS;
    });

    const error = await Assert.throwsAsync(() => DebianInstallTests.installAsync(runner), BuildException);

    Assert.areEqual(Resources.formatAptGetFailedAfterRetries([Resources.sudoNonInteractiveOption, Resources.aptGetCommand, ...Resources.aptGetInstallArguments, DebianInstallTests.FILE],
      [DebianInstallTests.createTimeout().message], "apt-get install stalled."), error.message);
    Assert.areEqual<unknown>("apt-get install stalled.", error.cause);
  }

  @TestMethod
  public async startsNoAttemptTheUpdateAndInstallsSharedTimeCannotHoldAsync(): Promise<void> {
    const updateClock = new RetryClockFixture();
    const installClock = new RetryClockFixture();
    const update = DebianInstallTests.createRunner(new Map([[DebianInstallTests.SIMULATE, DebianInstallTests.FAILURE]]),
      new Map([[DebianInstallTests.UPDATE, [DebianInstallTests.EXPIRED, DebianInstallTests.EXPIRED, ScriptedRunnerFixture.SUCCESS]]]), updateClock);
    const install = DebianInstallTests.createRunner(new Map([[DebianInstallTests.SIMULATE, DebianInstallTests.FAILURE]]),
      new Map([[DebianInstallTests.UPDATE, [DebianInstallTests.EXPIRED, ScriptedRunnerFixture.SUCCESS]],
        [DebianInstallTests.INSTALL, [DebianInstallTests.createTimeout(), ScriptedRunnerFixture.SUCCESS]]]), installClock);

    const updateError = await Assert.throwsAsync(() => DebianInstallTests.installAsync(update, true, updateClock), BuildException);
    const installError = await Assert.throwsAsync(() => DebianInstallTests.installAsync(install, true, installClock), BuildException);

    const timedOut = DebianInstallTests.EXPIRED_MESSAGE;
    Assert.areEqual(Resources.formatDebianDependenciesNotUpdated(DebianInstallTests.FILE, [], "refused", `${DebianInstallTests.UPDATE} timed out or could not fetch from the package archive in 2 of 3 attempts, `
      + `and the 6 minutes its update, download and install share hold no room for another:\nAttempt 1: ${timedOut}\nAttempt 2: ${timedOut}`), updateError.message);
    Assert.areEqual("15000", updateClock.pauses.join(" "));
    Assert.areEqual(Resources.formatAptGetOutOfTime([Resources.sudoNonInteractiveOption, Resources.aptGetCommand, ...Resources.aptGetInstallArguments, DebianInstallTests.FILE],
      [DebianInstallTests.createTimeout().message]), installError.message);
    Assert.areEqual([DebianInstallTests.FIELD, DebianInstallTests.QUERY, DebianInstallTests.SIMULATE, DebianInstallTests.UPDATE, DebianInstallTests.UPDATE, DebianInstallTests.DOWNLOAD, DebianInstallTests.INSTALL,
      DebianInstallTests.REMOVE].join("\n"), install.captured.join("\n"));
    Assert.areEqual("15000", installClock.pauses.join(" "));
  }

  @TestMethod
  public async pausesOnTheSystemClockWhenGivenNoneAsync(): Promise<void> {
    const runner = DebianInstallTests.createRunner(new Map(), new Map([[DebianInstallTests.INSTALL, [DebianInstallTests.UNFETCHED, ScriptedRunnerFixture.SUCCESS]]]));

    await PausedClockFixture.withoutPausesAsync(() => DebianInstall.installAsync(runner, DebianInstallTests.FILE, DebianInstallTests.SLUG, null, DebianInstallTests.FOLDER,
      DebianInstallTests.APPLICATION_ID, true), Resources.aptGetRetryPause);

    Assert.areEqual([DebianInstallTests.FIELD, DebianInstallTests.QUERY, DebianInstallTests.SIMULATE, DebianInstallTests.INSTALL, DebianInstallTests.INSTALL, DebianInstallTests.LINK].join("\n"),
      runner.captured.join("\n"));
  }

  @TestMethod
  public async triesAptGetOnceWhenItFailsForAnotherReasonAsync(): Promise<void> {
    const clock = new RetryClockFixture();
    const unstarted = new BuildException("sudo could not start");
    const runner = DebianInstallTests.createRunner(new Map([[DebianInstallTests.SIMULATE, DebianInstallTests.FAILURE]]), new Map([[DebianInstallTests.UPDATE, [unstarted]]]));
    const refused = DebianInstallTests.createRunner(new Map([[DebianInstallTests.INSTALL, DebianInstallTests.FAILURE]]));

    const error = await Assert.throwsAsync(() => DebianInstallTests.installAsync(runner, true, clock), BuildException);
    await Assert.throwsAsync(() => DebianInstallTests.installAsync(refused, true, clock), BuildException);

    Assert.areEqual(unstarted, error);
    Assert.areEqual([DebianInstallTests.FIELD, DebianInstallTests.QUERY, DebianInstallTests.SIMULATE, DebianInstallTests.UPDATE].join("\n"), runner.captured.join("\n"));
    Assert.areEqual([DebianInstallTests.FIELD, DebianInstallTests.QUERY, DebianInstallTests.SIMULATE, DebianInstallTests.INSTALL, DebianInstallTests.REMOVE].join("\n"), refused.captured.join("\n"));
    Assert.areEqual(0, clock.pauses.length);
  }

  @TestMethod
  public async refusesAnInstallThatLeavesNoCommandForItsProgramAsync(): Promise<void> {
    const failed = DebianInstallTests.createRunner(new Map([[DebianInstallTests.LINK, DebianInstallTests.FAILURE]]));
    const empty = DebianInstallTests.createRunner(new Map([[DebianInstallTests.LINK, ScriptedRunnerFixture.SUCCESS]]));

    const failure = await Assert.throwsAsync(() => DebianInstall.installAsync(failed, DebianInstallTests.FILE, DebianInstallTests.SLUG, null, DebianInstallTests.FOLDER, DebianInstallTests.APPLICATION_ID, true), BuildException);
    const blank = await Assert.throwsAsync(() => DebianInstall.installAsync(empty, DebianInstallTests.FILE, DebianInstallTests.SLUG, null, DebianInstallTests.FOLDER, DebianInstallTests.APPLICATION_ID, true), BuildException);

    Assert.areEqual(Resources.formatDebianCommandUnresolved("/usr/bin/sample-app", 1, "refused"), failure.message);
    Assert.areEqual(Resources.formatDebianCommandUnresolved("/usr/bin/sample-app", 0, String.empty), blank.message);
    Assert.areEqual([DebianInstallTests.FIELD, DebianInstallTests.QUERY, DebianInstallTests.SIMULATE, DebianInstallTests.INSTALL, DebianInstallTests.LINK, DebianInstallTests.REMOVE].join("\n"), failed.captured.join("\n"));
  }

  @TestMethod
  public async findsAPlainSandboxHelperAndALoadedProfileWhereRootCreatesUserNamespacesAsync(): Promise<void> {
    const runner = DebianInstallTests.createRunner(new Map());
    const install = await DebianInstallTests.installAsync(runner);

    const verified = await install.verifyAsync();

    Assert.areEqual([
      Resources.formatDebianSandboxHelperChecked(DebianInstallTests.HELPER, "0:755", true),
      "/opt/Sample App/resources/linux-update-install is 0:755, so only root can change the update installer the app runs.",
      Resources.formatDebianUpdatePolicyChecked(DebianInstallTests.POLICY_FILE, DebianInstallTests.UPDATE_INSTALLER),
      Resources.formatDebianProfileInstalled(DebianInstallTests.PROFILE),
      Resources.formatDebianPackageTypeChecked(DebianInstallTests.TYPE),
      Resources.formatDebianDesktopEntryChecked(DebianInstallTests.DESKTOP, true)
    ].join(Resources.lineSeparator), verified);
    Assert.areEqual([
      DebianInstallTests.PROBE, DebianInstallTests.STAT, DebianInstallTests.UPDATE_STAT, DebianInstallTests.ACTIONS, DebianInstallTests.POLICY, DebianInstallTests.ENABLED,
      DebianInstallTests.PARSE, DebianInstallTests.COMPARE, DebianInstallTests.LOADED, DebianInstallTests.TYPED, DebianInstallTests.HAS_ACTIONS,
      DebianInstallTests.HAS_EXEC
    ].join("\n"), runner.captured.slice(5).join("\n"));
  }

  @TestMethod
  public async expectsASetuidSandboxHelperWhereRootCannotCreateUserNamespacesAsync(): Promise<void> {
    const runner = DebianInstallTests.createRunner(new Map([
      [DebianInstallTests.PROBE, DebianInstallTests.FAILURE],
      [DebianInstallTests.STAT, new ProcessResult(0, "0:4755\n", String.empty)]
    ]));
    const install = await DebianInstallTests.installAsync(runner);

    const verified = await install.verifyAsync();

    Assert.isTrue(verified.startsWith(Resources.formatDebianSandboxHelperChecked(DebianInstallTests.HELPER, "0:4755", false)), verified);
  }

  @TestMethod
  public async refusesASandboxHelperTheScriptWouldNotLeaveAsync(): Promise<void> {
    const setuid = DebianInstallTests.createRunner(new Map([[DebianInstallTests.STAT, new ProcessResult(0, "0:4755\n", String.empty)]]));
    const missing = DebianInstallTests.createRunner(new Map([[DebianInstallTests.STAT, DebianInstallTests.FAILURE]]));
    const plain = DebianInstallTests.createRunner(new Map([[DebianInstallTests.PROBE, DebianInstallTests.FAILURE]]));

    const setuidError = await Assert.throwsAsync(async () => await (await DebianInstallTests.installAsync(setuid)).verifyAsync(), BuildException);
    const missingError = await Assert.throwsAsync(async () => await (await DebianInstallTests.installAsync(missing)).verifyAsync(), BuildException);
    const plainError = await Assert.throwsAsync(async () => await (await DebianInstallTests.installAsync(plain)).verifyAsync(), BuildException);

    Assert.areEqual(Resources.formatDebianSandboxHelperWrong(DebianInstallTests.HELPER, "0:4755", "0:755", true), setuidError.message);
    Assert.areEqual(Resources.formatDebianSandboxHelperWrong(DebianInstallTests.HELPER, "refused", "0:755", true), missingError.message);
    Assert.areEqual(Resources.formatDebianSandboxHelperWrong(DebianInstallTests.HELPER, "0:755", "0:4755", false), plainError.message);
  }

  @TestMethod
  public async refusesAnUpdateInstallerOnlyRootCannotChangeOrThatIsMissingAsync(): Promise<void> {
    const writable = DebianInstallTests.createRunner(new Map([[DebianInstallTests.UPDATE_STAT, new ProcessResult(0, "0:775\n", String.empty)]]));
    const owned = DebianInstallTests.createRunner(new Map([[DebianInstallTests.UPDATE_STAT, new ProcessResult(0, "1000:755\n", String.empty)]]));
    const missing = DebianInstallTests.createRunner(new Map([[DebianInstallTests.UPDATE_STAT, DebianInstallTests.FAILURE]]));

    const errors: string[] = [];
    for (const runner of [writable, owned, missing])
      errors.push((await Assert.throwsAsync(async () => await (await DebianInstallTests.installAsync(runner)).verifyAsync(), BuildException)).message);

    Assert.areEqual(JSON.stringify(["0:775", "1000:755", "refused"].map(t => Resources.formatDebianUpdateInstallerWrong(DebianInstallTests.UPDATE_INSTALLER, t, "0:755"))),
      JSON.stringify(errors));
    Assert.isTrue((errors[0] ?? String.empty).startsWith(`${DebianInstallTests.UPDATE_INSTALLER} is 0:775, not 0:755: `), errors[0]);
  }

  @TestMethod
  public async refusesAPolkitActionForAnotherProgramAndExpectsNoneWithoutPolkitAsync(): Promise<void> {
    const other = DebianInstallTests.createRunner(new Map([[DebianInstallTests.POLICY, DebianInstallTests.FAILURE]]));
    const none = DebianInstallTests.createRunner(new Map([[DebianInstallTests.ACTIONS, DebianInstallTests.FAILURE]]));

    const error = await Assert.throwsAsync(async () => await (await DebianInstallTests.installAsync(other)).verifyAsync(), BuildException);
    const verified = await (await DebianInstallTests.installAsync(none)).verifyAsync();

    Assert.areEqual(Resources.formatDebianUpdatePolicyWrong(DebianInstallTests.POLICY_FILE, DebianInstallTests.UPDATE_INSTALLER), error.message);
    Assert.isTrue(verified.includes(`${Resources.lineSeparator}${Resources.formatDebianUpdatePolicySkipped("/usr/share/polkit-1/actions")}${Resources.lineSeparator}`), verified);
    Assert.isFalse(none.captured.includes(DebianInstallTests.POLICY));
  }

  @TestMethod
  public async expectsNoProfileWhereAppArmorIsOffOrRefusesItAsync(): Promise<void> {
    const off = DebianInstallTests.createRunner(new Map([[DebianInstallTests.ENABLED, DebianInstallTests.FAILURE]]));
    const refused = DebianInstallTests.createRunner(new Map([[DebianInstallTests.PARSE, DebianInstallTests.FAILURE]]));

    const offVerified = await (await DebianInstallTests.installAsync(off)).verifyAsync();
    const refusedVerified = await (await DebianInstallTests.installAsync(refused)).verifyAsync();

    const typed = [String.empty, Resources.formatDebianPackageTypeChecked(DebianInstallTests.TYPE), Resources.formatDebianDesktopEntryChecked(DebianInstallTests.DESKTOP, true)]
      .join(Resources.lineSeparator);
    Assert.isTrue(offVerified.endsWith(`${Resources.formatDebianProfileSkipped(DebianInstallTests.PROFILE, false)}${typed}`), offVerified);
    Assert.isTrue(refusedVerified.endsWith(`${Resources.formatDebianProfileSkipped(DebianInstallTests.PROFILE, true)}${typed}`), refusedVerified);
    Assert.isFalse(off.captured.includes(DebianInstallTests.PARSE));
    Assert.isTrue(off.captured.includes(DebianInstallTests.PROFILE_MISSING));
    Assert.isFalse(refused.captured.includes(DebianInstallTests.COMPARE));
  }

  @TestMethod
  public async refusesAProfileTheScriptShouldHaveLeftOutAsync(): Promise<void> {
    const off = DebianInstallTests.createRunner(new Map([
      [DebianInstallTests.ENABLED, DebianInstallTests.FAILURE],
      [DebianInstallTests.PROFILE_MISSING, DebianInstallTests.FAILURE]
    ]));
    const refused = DebianInstallTests.createRunner(new Map([
      [DebianInstallTests.PARSE, DebianInstallTests.FAILURE],
      [DebianInstallTests.PROFILE_MISSING, DebianInstallTests.FAILURE]
    ]));

    const offError = await Assert.throwsAsync(async () => await (await DebianInstallTests.installAsync(off)).verifyAsync(), BuildException);
    const refusedError = await Assert.throwsAsync(async () => await (await DebianInstallTests.installAsync(refused)).verifyAsync(), BuildException);

    Assert.areEqual(Resources.formatDebianProfileUnexpected(DebianInstallTests.PROFILE, false), offError.message);
    Assert.areEqual(Resources.formatDebianProfileUnexpected(DebianInstallTests.PROFILE, true), refusedError.message);
  }

  @TestMethod
  public async refusesAProfileThatIsNotCopiedOrNotLoadedAsync(): Promise<void> {
    const differs = DebianInstallTests.createRunner(new Map([[DebianInstallTests.COMPARE, DebianInstallTests.FAILURE]]));
    const unloaded = DebianInstallTests.createRunner(new Map([[DebianInstallTests.LOADED, DebianInstallTests.FAILURE]]));

    const differsError = await Assert.throwsAsync(async () => await (await DebianInstallTests.installAsync(differs)).verifyAsync(), BuildException);
    const unloadedError = await Assert.throwsAsync(async () => await (await DebianInstallTests.installAsync(unloaded)).verifyAsync(), BuildException);

    Assert.areEqual(Resources.formatDebianProfileNotCopied(DebianInstallTests.PROFILE, DebianInstallTests.SOURCE), differsError.message);
    Assert.areEqual(Resources.formatDebianProfileNotLoaded(DebianInstallTests.SLUG, Resources.apparmorLoadedProfiles), unloadedError.message);
    Assert.isFalse(differs.captured.includes(DebianInstallTests.LOADED));
  }

  @TestMethod
  public async refusesAnInstalledCopyWhoseResourcesDoNotNameTheDebianPackageAsync(): Promise<void> {
    const runner = DebianInstallTests.createRunner(new Map([[DebianInstallTests.TYPED, DebianInstallTests.FAILURE]]));

    const error = await Assert.throwsAsync(async () => await (await DebianInstallTests.installAsync(runner)).verifyAsync(), BuildException);

    Assert.areEqual(Resources.formatDebianPackageTypeMissing(DebianInstallTests.TYPE), error.message);
    Assert.isTrue(error.message.startsWith("/opt/Sample App/resources/package-type doesn't hold deb,"), error.message);
  }

  @TestMethod
  public async refusesADesktopEntryWithoutANewWindowActionThatRunsTheInstalledProgramAsync(): Promise<void> {
    for (const [command, line] of [[DebianInstallTests.HAS_ACTIONS, DebianInstallTests.ACTIONS_LINE], [DebianInstallTests.HAS_EXEC, DebianInstallTests.EXEC_LINE]] as const) {
      const runner = DebianInstallTests.createRunner(new Map([[command, DebianInstallTests.FAILURE]]));

      const error = await Assert.throwsAsync(async () => await (await DebianInstallTests.installAsync(runner)).verifyAsync(), BuildException);

      Assert.areEqual(Resources.formatDebianDesktopEntryWrong(DebianInstallTests.DESKTOP, line, true), error.message);
    }
  }

  @TestMethod
  public async checksThatAOneWindowAppsDesktopEntryOffersNoNewWindowAsync(): Promise<void> {
    const plain = DebianInstallTests.createRunner(new Map([[DebianInstallTests.HAS_ACTIONS, DebianInstallTests.FAILURE], [DebianInstallTests.HAS_EXEC, DebianInstallTests.FAILURE]]));
    const offering = DebianInstallTests.createRunner(new Map([[DebianInstallTests.HAS_EXEC, DebianInstallTests.FAILURE]]));

    const verified = await (await DebianInstallTests.installAsync(plain, false)).verifyAsync();
    const error = await Assert.throwsAsync(async () => await (await DebianInstallTests.installAsync(offering, false)).verifyAsync(), BuildException);

    Assert.isTrue(verified.endsWith(Resources.formatDebianDesktopEntryChecked(DebianInstallTests.DESKTOP, false)), verified);
    Assert.areEqual(Resources.formatDebianDesktopEntryWrong(DebianInstallTests.DESKTOP, DebianInstallTests.ACTIONS_LINE, false), error.message);
  }

  @TestMethod
  public async removesThePackageAndFindsNothingLeftAsync(): Promise<void> {
    const runner = DebianInstallTests.createRunner(new Map());
    const install = await DebianInstallTests.installAsync(runner);

    const removed = await install.removeAsync();

    Assert.areEqual(Resources.formatDebianRemoved("sample-app", "/opt/Sample App", DebianInstallTests.PROFILE), removed);
    Assert.areEqual([DebianInstallTests.REMOVE, DebianInstallTests.FOLDER_MISSING, DebianInstallTests.PROFILE_MISSING].join("\n"), runner.captured.slice(5).join("\n"));
  }

  @TestMethod
  public async reportsARemovalThatFailsOrLeavesFilesAsync(): Promise<void> {
    const failed = DebianInstallTests.createRunner(new Map([[DebianInstallTests.REMOVE, DebianInstallTests.FAILURE]]));
    const folderLeft = DebianInstallTests.createRunner(new Map([[DebianInstallTests.FOLDER_MISSING, DebianInstallTests.FAILURE]]));
    const bothLeft = DebianInstallTests.createRunner(new Map([
      [DebianInstallTests.FOLDER_MISSING, DebianInstallTests.FAILURE],
      [DebianInstallTests.PROFILE_MISSING, DebianInstallTests.FAILURE]
    ]));

    const failure = await Assert.throwsAsync(async () => await (await DebianInstallTests.installAsync(failed)).removeAsync(), BuildException);
    const folderError = await Assert.throwsAsync(async () => await (await DebianInstallTests.installAsync(folderLeft)).removeAsync(), BuildException);
    const bothError = await Assert.throwsAsync(async () => await (await DebianInstallTests.installAsync(bothLeft)).removeAsync(), BuildException);

    Assert.areEqual(Resources.formatProcessFailed("sudo", [Resources.sudoNonInteractiveOption, Resources.aptGetCommand, ...Resources.aptGetRemoveArguments, "sample-app"], 1, "refused"),
      failure.message);
    Assert.areEqual(Resources.formatDebianRemovalLeft("sample-app", ["/opt/Sample App"]), folderError.message);
    Assert.areEqual(Resources.formatDebianRemovalLeft("sample-app", ["/opt/Sample App", DebianInstallTests.PROFILE]), bothError.message);
  }

  private static createTimeout(): ProcessTimeoutException {
    return new ProcessTimeoutException("sudo", Resources.installerTimeout, DebianInstallTests.STALLED);
  }

  private static createRunner(answers: ReadonlyMap<string, ProcessResult>, turns: ReadonlyMap<string, (ProcessResult | Error)[]> = new Map(),
    clock: RetryClockFixture = new RetryClockFixture()): ScriptedRunnerFixture {
    return new ScriptedRunnerFixture((command, commandArguments) => {
      const line = ScriptedRunnerFixture.format(command, commandArguments);
      const turn = turns.get(line)?.shift();
      if (turn instanceof ProcessTimeoutException || turn === DebianInstallTests.EXPIRED)
        clock.advance(Resources.installerTimeout + Resources.processTreeGrace);
      if (turn instanceof Error)
        throw turn;
      if (!Object.isUndefined(turn))
        return turn;
      const answer = answers.get(line);
      if (!Object.isUndefined(answer))
        return answer;
      if (line === DebianInstallTests.FIELD)
        return new ProcessResult(0, "sample-app\n", String.empty);
      if (line === DebianInstallTests.LINK)
        return new ProcessResult(0, `${DebianInstallTests.COMMAND}\n`, String.empty);
      if (line === DebianInstallTests.STAT || line === DebianInstallTests.UPDATE_STAT)
        return new ProcessResult(0, "0:755\n", String.empty);
      return ScriptedRunnerFixture.SUCCESS;
    });
  }

  private static installAsync(runner: ScriptedRunnerFixture, isManyWindows: boolean = true, clock: RetryClockFixture = new RetryClockFixture(),
    output: PassThrough = new PassThrough()): Promise<DebianInstall> {
    return DebianInstall.installAsync(runner, DebianInstallTests.FILE, DebianInstallTests.SLUG, null, DebianInstallTests.FOLDER, DebianInstallTests.APPLICATION_ID, isManyWindows,
      output, clock);
  }
}
