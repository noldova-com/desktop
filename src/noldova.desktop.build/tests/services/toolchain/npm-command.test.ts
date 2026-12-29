/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { readdir, rm } from "node:fs/promises";
import path from "node:path";
import { PassThrough } from "node:stream";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { FolderCreation } from "../../../src/services/files/folder-creation.js";
import { BuildException } from "../../../src/exceptions/build.exception.js";
import { ProcessTimeoutException } from "../../../src/exceptions/process-timeout.exception.js";
import { Resources } from "../../../src/resources.js";
import { NpmCommand } from "../../../src/services/toolchain/npm-command.js";
import { RecordingRunnerFixture } from "../../fixtures/recording-runner.fixture.js";
import { NpmAnswer } from "../../fixtures/npm-answer.fixture.js";
import { PausedTimersFixture } from "../../fixtures/paused-timers.fixture.js";
import { NpmInstallRunFixture } from "../../fixtures/npm-install-run.fixture.js";
import { ScriptedNpmRunnerFixture } from "../../fixtures/scripted-npm-runner.fixture.js";
import { TemporaryFolderRunnerFixture } from "../../fixtures/temporary-folder-runner.fixture.js";

@TestClass
export class NpmCommandTests {
  @TestMethod
  public async runsNpmFromItsPathWithNodeInTheFolder(): Promise<void> {
    const runner = new RecordingRunnerFixture();

    const result = await new NpmCommand(runner, { npm_execpath: "/tools/npm-cli.js" }).runAsync(["ci", "--ignore-scripts"], "/app");

    Assert.areEqual("done", result.output);
    Assert.areEqual([process.execPath, "/tools/npm-cli.js", "ci", "--ignore-scripts", "/app", String(Resources.npmCommandTimeout)].join("|"), runner.calls.map(t => t.join("|")).join());
  }

  @TestMethod
  public async refusesToRunWithoutNpmsPath(): Promise<void> {
    for (const environment of [{}, { npm_execpath: "" }]) {
      const error = await Assert.throwsAsync(() => new NpmCommand(new RecordingRunnerFixture(), environment).runAsync(["ci"], "/app"), BuildException);

      Assert.areEqual(Resources.npmUnavailable, error.message);
    }
  }

  @TestMethod
  public async keepsNodesCompileCacheOutOfTheTemporaryFolderATestGivesNpm(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("npm-command-");
    try {
      const temporary = path.join(folder, "temporary");

      await new NpmCommand(await TemporaryFolderRunnerFixture.createAsync(temporary), process.env).runAsync(["--version"], folder);

      Assert.areEqual("global.npmrc,user.npmrc", (await readdir(temporary)).sort().join());
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 25 });
    }
  }

  @TestMethod
  public async installsWithAShortFetchTimeoutUnderItsAttemptsLimitAndLogsInAFolderItRemoves(): Promise<void> {
    const { runner, output, result } = await NpmCommandTests.installAsync([NpmAnswer.Done]);

    Assert.areEqual(0, result.exitCode);
    Assert.areEqual(String.empty, output);
    Assert.areEqual(
      ["/tools/npm-cli.js", "install", "a.tgz", ...Resources.npmInstallFetchArguments, "/app", String(Resources.npmInstallAttemptTimeout)].join("|"),
      runner.calls.map(t => t.join("|")).join());
    Assert.isTrue(Resources.npmInstallAttempts * Resources.npmInstallAttemptTimeout + Resources.npmInstallRetryPause < Resources.npmCommandTimeout);
    Assert.isFalse(runner.logFolders.some(t => t.length === 0 || existsSync(t)), runner.logFolders.join());
  }

  @TestMethod
  public async installsAgainWhenTheFirstAttemptNeverAnswersAndSaysSo(): Promise<void> {
    const { runner, output, result } = await NpmCommandTests.installAsync([NpmAnswer.Never, NpmAnswer.Done]);

    Assert.areEqual(0, result.exitCode);
    Assert.areEqual(2, runner.calls.length);
    Assert.areEqual("Installing @app/notes didn't finish within 240 seconds, so it starts again in 0 seconds.\n", output);
    Assert.areEqual("Installing @app/notes didn't finish within 240 seconds, so it starts again in 5 seconds.\n",
      Resources.formatNpmInstallRetried("Installing @app/notes", true, Resources.npmInstallRetryPause));
  }

  @TestMethod
  public async failsNamingTheStepWhenNoAttemptAnswers(): Promise<void> {
    const runner = new ScriptedNpmRunnerFixture([NpmAnswer.Never, NpmAnswer.Never, NpmAnswer.Done]);

    const error = await Assert.throwsAsync(() => NpmCommandTests.create(runner).installAsync(["install", "a.tgz"], "/app", "Installing @app/notes", new PassThrough(), 0),
      BuildException);

    Assert.areEqual("Installing @app/notes didn't finish within 240 seconds, 2 times.", error.message);
    Assert.areEqual(2, runner.calls.length);
  }

  @TestMethod
  public async failsSayingAnEarlierAttemptStalledWhenTheLastNeverAnswers(): Promise<void> {
    const runner = new ScriptedNpmRunnerFixture([NpmAnswer.Stalled, NpmAnswer.Never, NpmAnswer.Done]);

    const error = await Assert.throwsAsync(() => NpmCommandTests.create(runner).installAsync(["install", "a.tgz"], "/app", "Installing @app/notes", new PassThrough(), 0),
      BuildException);

    Assert.areEqual("Installing @app/notes didn't finish within 240 seconds after an earlier attempt stopped on a network failure npm doesn't retry.", error.message);
    Assert.areEqual(2, runner.calls.length);
  }

  @TestMethod
  public async installsAgainAfterAReadThatStalledAndSaysSo(): Promise<void> {
    const { runner, output, result } = await NpmCommandTests.installAsync([NpmAnswer.Stalled, NpmAnswer.Done]);

    Assert.areEqual(0, result.exitCode);
    Assert.areEqual(2, runner.calls.length);
    Assert.areEqual("Installing @app/notes stopped on a network failure npm doesn't retry, so it starts again in 0 seconds.\n", output);
  }

  @TestMethod
  public async installsAgainAfterARegistryLookupThatFailedAndSaysSo(): Promise<void> {
    const { runner, output, result } = await NpmCommandTests.installAsync([NpmAnswer.Unresolved, NpmAnswer.Done]);

    Assert.areEqual(0, result.exitCode);
    Assert.areEqual(2, runner.calls.length);
    Assert.areEqual("Installing @app/notes stopped on a network failure npm doesn't retry, so it starts again in 0 seconds.\n", output);
  }

  @TestMethod
  public async givesTheLastAttemptsFailureAfterTwoStalls(): Promise<void> {
    const { runner, result } = await NpmCommandTests.installAsync([NpmAnswer.Stalled, NpmAnswer.Stalled, NpmAnswer.Done]);

    Assert.areEqual(1, result.exitCode);
    Assert.areEqual(2, runner.calls.length);
  }

  @TestMethod
  public async failsAtOnceWhenNpmCannotStart(): Promise<void> {
    const runner = new ScriptedNpmRunnerFixture([NpmAnswer.Unstarted, NpmAnswer.Done]);

    const error = await Assert.throwsAsync(() => NpmCommandTests.create(runner).installAsync(["install", "a.tgz"], "/app", "Installing @app/notes", new PassThrough(), 0),
      BuildException);

    Assert.areEqual("npm could not start.", error.message);
    Assert.areEqual(1, runner.calls.length);
  }

  @TestMethod
  public async failsAtOnceOnAnyOtherError(): Promise<void> {
    const { runner, output, result } = await NpmCommandTests.installAsync([NpmAnswer.Failed, NpmAnswer.Done]);

    Assert.areEqual(1, result.exitCode);
    Assert.areEqual(1, runner.calls.length);
    Assert.areEqual(String.empty, output);
  }

  @TestMethod
  public async runsNpmCiOnceAndSaysNothingWhenItInstalls(): Promise<void> {
    const { runner, output, result, keptLogs } = await NpmCommandTests.ciAsync([NpmAnswer.Done]);

    Assert.areEqual(0, result.exitCode);
    Assert.areEqual(String.empty, output);
    Assert.areEqual(["/tools/npm-cli.js", "ci", "--no-audit", "/app", String(Resources.npmCommandTimeout)].join("|"), runner.calls.map(t => t.join("|")).join());
    Assert.areEqual("false", keptLogs.join());
  }

  @TestMethod
  public async runsNpmCiAgainAfterEachNetworkFailureAndSaysSo(): Promise<void> {
    const { runner, output, result, keptLogs } = await NpmCommandTests.ciAsync([NpmAnswer.Stalled, NpmAnswer.Unresolved, NpmAnswer.Stalled, NpmAnswer.Done]);

    Assert.areEqual(0, result.exitCode);
    Assert.areEqual(4, runner.calls.length);
    Assert.areEqual([5, 30, 60].map(t => `npm ci stopped on a network failure npm doesn't retry, so it runs again in ${t} seconds.\n`).join(String.empty), output);
    Assert.areEqual("false,false,false,false", keptLogs.join());
  }

  @TestMethod
  public async givesTheFourthRunsFailureOfNpmCiWithItsLogAndRunsNoFifth(): Promise<void> {
    const { runner, result, keptLogs } = await NpmCommandTests.ciAsync([NpmAnswer.Stalled, NpmAnswer.Stalled, NpmAnswer.Stalled, NpmAnswer.Unresolved, NpmAnswer.Done]);

    Assert.areEqual("npm error code ENOTFOUND", result.errorOutput);
    Assert.areEqual(4, runner.calls.length);
    Assert.areEqual("false,false,false,true", keptLogs.join());
  }

  @TestMethod
  public async givesNpmCisFailureAtOnceWithItsLogOnAnyOtherError(): Promise<void> {
    const { runner, output, result, keptLogs } = await NpmCommandTests.ciAsync([NpmAnswer.Failed, NpmAnswer.Done]);

    Assert.areEqual("npm error code E404", result.errorOutput);
    Assert.areEqual(1, runner.calls.length);
    Assert.areEqual("true", keptLogs.join());
    Assert.areEqual(String.empty, output);
  }

  @TestMethod
  public async runsNpmCiNoMoreOnceTheNextRunWouldStartMoreThanTenMinutesAfterTheFirst(): Promise<void> {
    const { runner, output, result, keptLogs } = await NpmCommandTests.ciAsync([NpmAnswer.Stalled, NpmAnswer.Stalled, NpmAnswer.Done], [0, 595_000, 595_001]);

    Assert.areEqual(1, result.exitCode);
    Assert.areEqual(2, runner.calls.length);
    Assert.areEqual("false,true", keptLogs.join());
    Assert.areEqual("npm ci stopped on a network failure npm doesn't retry, so it runs again in 5 seconds.\n"
      + "npm ci stopped on a network failure npm doesn't retry, and another run would start more than 10 minutes after the first, so the install fails.\n", output);
  }

  @TestMethod
  public async removesTheLogOfAnNpmCiThatDoesNotFinish(): Promise<void> {
    const runner = new ScriptedNpmRunnerFixture([NpmAnswer.Never]);

    await Assert.throwsAsync(() => NpmCommandTests.create(runner).ciAsync(["ci"], "/app", new PassThrough()), ProcessTimeoutException);

    Assert.areEqual("1,false", [runner.logFolders.length, ...runner.logFolders.map(t => existsSync(t))].join());
  }

  private static create(runner: ScriptedNpmRunnerFixture): NpmCommand {
    return new NpmCommand(runner, { npm_execpath: "/tools/npm-cli.js" });
  }

  private static async ciAsync(answers: readonly NpmAnswer[], times: readonly number[] = [0]): Promise<NpmInstallRunFixture> {
    const runner = new ScriptedNpmRunnerFixture(answers);
    const stream = new PassThrough();
    const chunks: string[] = [];
    stream.on("data", (t: Buffer) => chunks.push(t.toString("utf8")));
    let reads = 0;
    const now = (): number => times[Math.min(reads++, times.length - 1)] ?? 0;
    const result = await PausedTimersFixture.withoutPausesAsync(() => NpmCommandTests.create(runner).ciAsync(["ci", "--no-audit"], "/app", stream, now), Resources.npmCiRetryLimit);
    const keptLogs = runner.logFolders.map(t => existsSync(t));
    await Promise.all(runner.logFolders.map(t => rm(t, { recursive: true, force: true })));
    return new NpmInstallRunFixture(runner, chunks.join(String.empty), result, keptLogs);
  }

  private static async installAsync(answers: readonly NpmAnswer[]): Promise<NpmInstallRunFixture> {
    const runner = new ScriptedNpmRunnerFixture(answers);
    const stream = new PassThrough();
    const chunks: string[] = [];
    stream.on("data", (t: Buffer) => chunks.push(t.toString("utf8")));
    const result = await NpmCommandTests.create(runner).installAsync(["install", "a.tgz"], "/app", "Installing @app/notes", stream, 0);
    return new NpmInstallRunFixture(runner, chunks.join(String.empty), result);
  }
}
