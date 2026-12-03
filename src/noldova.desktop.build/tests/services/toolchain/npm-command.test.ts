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
import type { ProcessResult } from "../../../src/models/processes/process-result.js";
import { BuildException } from "../../../src/exceptions/build.exception.js";
import { Resources } from "../../../src/resources.js";
import { NpmCommand } from "../../../src/services/toolchain/npm-command.js";
import { RecordingRunnerFixture } from "../../fixtures/recording-runner.fixture.js";
import { type NpmAnswer, ScriptedNpmRunnerFixture } from "../../fixtures/scripted-npm-runner.fixture.js";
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
    const { runner, output, result } = await NpmCommandTests.installAsync(["done"]);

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
    const { runner, output, result } = await NpmCommandTests.installAsync(["never", "done"]);

    Assert.areEqual(0, result.exitCode);
    Assert.areEqual(2, runner.calls.length);
    Assert.areEqual("Installing @app/notes didn't finish within 240 seconds, so it starts again in 5 seconds.\n", output);
  }

  @TestMethod
  public async failsNamingTheStepWhenNoAttemptAnswers(): Promise<void> {
    const runner = new ScriptedNpmRunnerFixture(["never", "never", "done"]);

    const error = await Assert.throwsAsync(() => NpmCommandTests.create(runner).installAsync(["install", "a.tgz"], "/app", "Installing @app/notes", new PassThrough()), BuildException);

    Assert.areEqual("Installing @app/notes didn't finish within 240 seconds, 2 times.", error.message);
    Assert.areEqual(2, runner.calls.length);
  }

  @TestMethod
  public async installsAgainAfterAReadThatStalledAndSaysSo(): Promise<void> {
    const { runner, output, result } = await NpmCommandTests.installAsync(["stalled", "done"]);

    Assert.areEqual(0, result.exitCode);
    Assert.areEqual(2, runner.calls.length);
    Assert.areEqual("Installing @app/notes stopped on a network failure npm doesn't retry, so it starts again in 5 seconds.\n", output);
  }

  @TestMethod
  public async installsAgainAfterARegistryLookupThatFailedAndSaysSo(): Promise<void> {
    const { runner, output, result } = await NpmCommandTests.installAsync(["unresolved", "done"]);

    Assert.areEqual(0, result.exitCode);
    Assert.areEqual(2, runner.calls.length);
    Assert.areEqual("Installing @app/notes stopped on a network failure npm doesn't retry, so it starts again in 5 seconds.\n", output);
  }

  @TestMethod
  public async givesTheLastAttemptsFailureAfterTwoStalls(): Promise<void> {
    const { runner, result } = await NpmCommandTests.installAsync(["stalled", "stalled", "done"]);

    Assert.areEqual(1, result.exitCode);
    Assert.areEqual(2, runner.calls.length);
  }

  @TestMethod
  public async failsAtOnceWhenNpmCannotStart(): Promise<void> {
    const runner = new ScriptedNpmRunnerFixture(["unstarted", "done"]);

    const error = await Assert.throwsAsync(() => NpmCommandTests.create(runner).installAsync(["install", "a.tgz"], "/app", "Installing @app/notes", new PassThrough()), BuildException);

    Assert.areEqual("npm could not start.", error.message);
    Assert.areEqual(1, runner.calls.length);
  }

  @TestMethod
  public async failsAtOnceOnAnyOtherError(): Promise<void> {
    const { runner, output, result } = await NpmCommandTests.installAsync(["failed", "done"]);

    Assert.areEqual(1, result.exitCode);
    Assert.areEqual(1, runner.calls.length);
    Assert.areEqual(String.empty, output);
  }

  private static create(runner: ScriptedNpmRunnerFixture): NpmCommand {
    return new NpmCommand(runner, { npm_execpath: "/tools/npm-cli.js" });
  }

  private static async installAsync(answers: readonly NpmAnswer[]): Promise<{ runner: ScriptedNpmRunnerFixture; output: string; result: ProcessResult }> {
    const runner = new ScriptedNpmRunnerFixture(answers);
    const stream = new PassThrough();
    const chunks: string[] = [];
    stream.on("data", (t: Buffer) => chunks.push(t.toString("utf8")));
    const result = await NpmCommandTests.create(runner).installAsync(["install", "a.tgz"], "/app", "Installing @app/notes", stream);
    return { runner, output: chunks.join(String.empty), result };
  }
}
