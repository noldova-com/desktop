/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { channel } from "node:diagnostics_channel";
import path from "node:path";
import { PassThrough } from "node:stream";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { ProcessResult } from "../../../src/models/processes/process-result.js";
import { Resources } from "../../../src/resources.js";
import { ProcessRunner } from "../../../src/services/processes/process-runner.js";
import { ElectronBinary } from "../../../src/services/desktop/electron-binary.js";
import { NamedEngineInstall } from "../../../src/services/desktop/named-engine-install.js";
import { DevelopmentFolderFixture } from "../../fixtures/development-folder.fixture.js";
import { NamedEngineFixture } from "../../fixtures/named-engine.fixture.js";
import { PausedClockFixture } from "../../fixtures/paused-clock.fixture.js";
import { TarballServerFixture } from "../../fixtures/tarball-server.fixture.js";
import { PausedTimersFixture } from "../../fixtures/paused-timers.fixture.js";
import { ScriptedRunnerFixture } from "../../fixtures/scripted-runner.fixture.js";

@TestClass
export class ElectronBinaryTests {
  private static readonly PAUSE: number = 15_000;
  private static readonly INSTALLING: string = "Installing Electron's binary...\n";

  @TestMethod
  public async installsNothingWithoutElectronsInstallerOrWhenItsBinaryIsThereAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    const runner = new ScriptedRunnerFixture();
    const binary = new ElectronBinary(folder.path, runner);
    const output = new PassThrough();

    await binary.installAsync(output);
    await folder.writeAsync(["node_modules", "electron", "install.js"], String.empty);
    await ElectronBinaryTests.installElectronAsync(folder);
    await binary.installAsync(output);

    Assert.isTrue(await binary.isInstalledAsync());
    Assert.isNull(output.read(output.readableLength));
    Assert.areEqual(0, runner.captured.length);
  }

  @TestMethod
  public async callsAPathWithoutItsBinaryNotInstalledAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeAsync(["node_modules", "electron", "path.txt"], "electron");

    Assert.isFalse(await new ElectronBinary(folder.path, new ScriptedRunnerFixture()).isInstalledAsync());
  }

  @TestMethod
  public async runsTheInstallerUntilTheBinaryIsThereAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    const installer = await folder.writeAsync(["node_modules", "electron", "install.js"], String.empty);
    const answers = [new ProcessResult(1, String.empty, "TypeError: fetch failed\n"), new ProcessResult(1, String.empty, "Error: Response code 503 (Service Unavailable)\n")];
    const runner = new ScriptedRunnerFixture(async () => {
      const answer = answers.shift();
      if (!Object.isUndefined(answer))
        return answer;
      await ElectronBinaryTests.installElectronAsync(folder);
      return ScriptedRunnerFixture.SUCCESS;
    });
    const output = new PassThrough();
    const chunks: string[] = [];
    output.on("data", (t: Buffer) => chunks.push(t.toString()));

    await PausedTimersFixture.withoutPausesAsync(() => new ElectronBinary(folder.path, runner, "arm64", { SAMPLE_SETTING: "kept" }).installAsync(output), ElectronBinaryTests.PAUSE);

    Assert.areEqual([
      ElectronBinaryTests.INSTALLING,
      "Electron's binary could not be installed (attempt 1 of 7): exit code 1: TypeError: fetch failed. Trying again in 5 seconds.\n",
      "Electron's binary could not be installed (attempt 2 of 7): exit code 1: Error: Response code 503 (Service Unavailable). Trying again in 15 seconds.\n"
    ].join(String.empty), chunks.join(String.empty));
    Assert.areEqual(1, new Set(runner.captured).size);
    Assert.isTrue(runner.captured.every(t => t.startsWith(`${path.basename(process.execPath)} --import file:`) && t.endsWith(`electron-download-errors.js ${installer}`)));
    Assert.areEqual(3, runner.captured.length);
    Assert.areEqual("arm64|kept", [runner.environments[0]?.["npm_config_arch"], runner.environments[0]?.["SAMPLE_SETTING"]].join("|"));
  }

  @TestMethod
  public async spreadsRepeatedNetworkFailuresOverTenMinutesAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeAsync(["node_modules", "electron", "install.js"], String.empty);
    const attempts: number[] = [];
    const runner = new ScriptedRunnerFixture(() => {
      attempts.push(Date.now());
      return new ProcessResult(1, String.empty, "Error: connect ECONNREFUSED");
    });
    const output = new PassThrough();
    const chunks: string[] = [];
    output.on("data", (t: Buffer) => chunks.push(t.toString()));

    await Assert.throwsAsync(() => PausedClockFixture.withoutPausesAsync(() => new ElectronBinary(folder.path, runner).installAsync(output), 5_000), BuildException);

    const start = attempts[0] ?? 0;
    Assert.areEqual("0,5000,20000,60000,150000,330000,600000", attempts.map(t => t - start).join());
    Assert.areEqual(6, chunks.join(String.empty).split("ECONNREFUSED").length - 1);
  }

  @TestMethod
  public async reportsOnlyTheNetworkCodeWithoutRequestDetailsAsync(): Promise<void> {
    const errors = channel("undici:request:error");
    const { ElectronDownloadErrors } = await import("../../../src/services/desktop/electron-download-errors.js");
    const chunks: string[] = [];
    const writing = mock.method(process.stderr, "write", (text: string) => {
      chunks.push(text);
      return true;
    });
    try {
      errors.publish(null);
      errors.publish({});
      errors.publish({ error: new Error("request failed") });
      errors.publish({ error: Object.assign(new Error("request failed"), { code: "ECONNREFUSED" }), request: "request details" });
    }
    finally {
      errors.unsubscribe(ElectronDownloadErrors.report);
      writing.mock.restore();
    }

    Assert.areEqual("ECONNREFUSED\n", chunks.join(String.empty));
  }

  @TestMethod
  public async reportsTheNetworkCauseWhenTheInstallerPrintsOnlyTheStackAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await using server = await TarballServerFixture.inTurnAsync([request => request.socket.destroy()]);
    await folder.writeAsync(["node_modules", "electron", "install.js"],
      `fetch("${server.url}").catch(error => { console.error(error.stack); process.exitCode = 1; });`);
    const runner = new ScriptedRunnerFixture(async (command, args) => {
      if (server.requests() === 0) {
        const result = await new ProcessRunner().captureAsync(command, args, folder.path, 30_000);
        mock.timers.enable({ apis: ["setTimeout"] });
        setImmediate(() => mock.timers.tick(5_000));
        return result;
      }
      await ElectronBinaryTests.installElectronAsync(folder);
      return ScriptedRunnerFixture.SUCCESS;
    });
    const output = new PassThrough();
    const chunks: string[] = [];
    output.on("data", (t: Buffer) => chunks.push(t.toString()));
    try {
      await new ElectronBinary(folder.path, runner).installAsync(output);
    }
    finally {
      mock.timers.reset();
    }

    const text = chunks.join(String.empty);
    Assert.isTrue(/UND_ERR_SOCKET|ECONNRESET/.test(text), text);
    Assert.areEqual(2, runner.captured.length);
  }

  @TestMethod
  public async retriesAndReportsFailedNameLookupsAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeAsync(["node_modules", "electron", "install.js"], String.empty);
    const runner = new ScriptedRunnerFixture(() => new ProcessResult(1, String.empty, "ENOTFOUND\nTypeError: fetch failed"));
    const output = new PassThrough();
    const chunks: string[] = [];
    output.on("data", (t: Buffer) => chunks.push(t.toString()));

    const error = await Assert.throwsAsync(
      () => PausedTimersFixture.withoutPausesAsync(() => new ElectronBinary(folder.path, runner).installAsync(output), ElectronBinaryTests.PAUSE), BuildException);

    Assert.isTrue(error.message.includes("ENOTFOUND"));
    Assert.areEqual(7, runner.captured.length);
    Assert.areEqual(6, chunks.filter(t => t.includes("ENOTFOUND")).length);
  }

  @TestMethod
  @TestData("ENOSPC")
  @TestData("EACCES")
  @TestData("CERT_HAS_EXPIRED")
  @TestData("ERR_TLS_CERT_ALTNAME_INVALID")
  @TestData("UNABLE_TO_VERIFY_LEAF_SIGNATURE")
  @TestData("SELF_SIGNED_CERT_IN_CHAIN")
  @TestData("DEPTH_ZERO_SELF_SIGNED_CERT")
  @TestData("UNABLE_TO_GET_ISSUER_CERT_LOCALLY")
  @TestData("UNABLE_TO_GET_ISSUER_CERT")
  @TestData("CERT_NOT_YET_VALID")
  public async stopsOnPermanentErrorsEvenWhenFetchFailedAsync(code: string): Promise<void> {
    await ElectronBinaryTests.expectNoRetryAsync(`${code}\nTypeError: fetch failed`);
  }

  @TestMethod
  public async stopsAtOnceOnAChecksumMismatchAsync(): Promise<void> {
    await ElectronBinaryTests.expectNoRetryAsync("Generated checksum for \"electron.zip\" did not match expected checksum.");
  }

  @TestMethod
  public async givesUpWithTheLastFailureAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeAsync(["node_modules", "electron", "install.js"], String.empty);
    const runner = new ScriptedRunnerFixture(() => new ProcessResult(1, String.empty, "TypeError: fetch failed\n"));

    const error = await Assert.throwsAsync(
      () => PausedTimersFixture.withoutPausesAsync(() => new ElectronBinary(folder.path, runner).installAsync(new PassThrough()), ElectronBinaryTests.PAUSE), BuildException);

    Assert.areEqual("Electron's binary could not be installed in 7 attempts; the last failed with exit code 1: TypeError: fetch failed.", error.message);
    Assert.areEqual(7, runner.captured.length);
  }

  @TestMethod
  public async failsAtOnceWhenTheInstallerFailsOtherThanOnTheNetworkAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeAsync(["node_modules", "electron", "install.js"], String.empty);
    const failure = "Error: Response code 404 (Not Found) for https://example.com/electron.zip";
    const runner = new ScriptedRunnerFixture(() => new ProcessResult(1, String.empty, `${failure}\n`));

    const error = await Assert.throwsAsync(
      () => PausedTimersFixture.withoutPausesAsync(() => new ElectronBinary(folder.path, runner).installAsync(new PassThrough()), ElectronBinaryTests.PAUSE), BuildException);

    Assert.areEqual(Resources.formatDownloadNotRetried(Resources.electronSubject, Resources.formatExitCodeProblem(1, failure)), error.message);
    Assert.areEqual(1, runner.captured.length);
  }

  @TestMethod
  public async failsAtOnceWhenTheInstallerSucceedsButLeavesNoBinaryAsync(): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeAsync(["node_modules", "electron", "install.js"], String.empty);
    const runner = new ScriptedRunnerFixture(() => new ProcessResult(0, String.empty, String.empty));

    const error = await Assert.throwsAsync(
      () => PausedTimersFixture.withoutPausesAsync(() => new ElectronBinary(folder.path, runner).installAsync(new PassThrough()), ElectronBinaryTests.PAUSE), BuildException);

    Assert.areEqual(Resources.formatDownloadNotRetried(Resources.electronSubject, Resources.electronStillMissing), error.message);
    Assert.areEqual(1, runner.captured.length);
  }

  @TestMethod
  public async takesTheElectronThatTheAppNamesAndLeavesElectronsPackageAloneAsync(): Promise<void> {
    await using engine = await NamedEngineFixture.createAsync();
    const selection = await engine.selectAsync();
    await new NamedEngineInstall(selection, engine.download).runAsync(new PassThrough());
    await engine.writeAsync({ "node_modules/electron/install.js": String.empty });
    const runner = new ScriptedRunnerFixture();

    await new ElectronBinary(engine.path, runner, "x64", {}, "linux").installAsync(new PassThrough());

    Assert.areEqual(0, runner.captured.length);
    Assert.areEqual(1, engine.requests.length);
  }

  private static async expectNoRetryAsync(message: string): Promise<void> {
    await using folder = await DevelopmentFolderFixture.createAsync();
    await folder.writeAsync(["node_modules", "electron", "install.js"], String.empty);
    const runner = new ScriptedRunnerFixture(() => new ProcessResult(1, String.empty, message));

    const failure = await Assert.throwsAsync(
      () => PausedTimersFixture.withoutPausesAsync(() => new ElectronBinary(folder.path, runner).installAsync(new PassThrough()), ElectronBinaryTests.PAUSE), BuildException);

    Assert.isTrue(failure.message.includes(message));
    Assert.areEqual(1, runner.captured.length);
  }

  private static async installElectronAsync(folder: DevelopmentFolderFixture): Promise<void> {
    await folder.writeAsync(["node_modules", "electron", "path.txt"], "electron");
    await folder.writeAsync(["node_modules", "electron", "dist", "electron"], "electron");
  }
}
