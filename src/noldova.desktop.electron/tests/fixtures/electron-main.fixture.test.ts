/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, AssertFailedException, TestClass, TestMethod } from "@noldova/context.testing";

import { ElectronMainFixture, StartedMainProcess } from "./electron-main.fixture.js";

@TestClass
export class ElectronMainFixtureTests {
  private static readonly STARTED: string = "endless main started";
  private static readonly READY: string = "endless main ready";
  private static readonly LIMIT: number = 1_000;
  private static readonly READY_LIMIT: number = 20_000;
  private static readonly NEVER_PRINTED: string = "never printed";

  @TestMethod
  public async failsAtTheLimitSayingTheMainStillRanWithBothPipesOpenItsErrorsAndOnMacOSItsProcessesAndASampleAsync(): Promise<void> {
    const started = ElectronMainFixture.start("endless-main.fixture.js", ["--no-sandbox", "--ozone-platform=headless"],
      { ...process.env, ELECTRON_ENABLE_LOGGING: "1" });
    try {
      await started.waitForErrorsAsync(ElectronMainFixtureTests.READY, ElectronMainFixtureTests.READY_LIMIT, "The endless main");
      const begun = Date.now();

      const failure = await Assert.throwsAsync(() => started.endAsync(ElectronMainFixtureTests.LIMIT, "The endless main"), AssertFailedException);
      const waited = Date.now() - begun;

      Assert.isTrue(failure.message.startsWith("The endless main did not end within 1 seconds: it still ran, its output pipe was still open, and its error pipe was still open. "), failure.message);
      Assert.isTrue(failure.message.includes(`${ElectronMainFixtureTests.STARTED}\n`), failure.message);
      Assert.isTrue(failure.message.includes(ElectronMainFixtureTests.READY), failure.message);
      Assert.isTrue(waited >= ElectronMainFixtureTests.LIMIT - 50, String(waited));
      Assert.areEqual(process.platform === "darwin", failure.message.includes(`Electron's processes at the limit, the main one ${String(started.process.pid)}:`), failure.message);
      Assert.areEqual(process.platform === "darwin" && !StartedMainProcess.isHosted, failure.message.includes(`sample of ${String(started.process.pid)} at the limit:\n`), failure.message);
      Assert.areEqual(process.platform === "darwin" && StartedMainProcess.isHosted, failure.message.includes(StartedMainProcess.SAMPLE_SKIPPED), failure.message);
    }
    finally {
      started.process.kill("SIGKILL");
    }
  }

  @TestMethod
  public async failsWaitingForErrorsAtTheLimitSayingTheMainStillRanWithItsErrorsAndOnMacOSItsProcessesAsync(): Promise<void> {
    const started = ElectronMainFixture.start("endless-main.fixture.js", ["--no-sandbox", "--ozone-platform=headless"]);
    try {
      const begun = Date.now();

      const failure = await Assert.throwsAsync(() => started.waitForErrorsAsync(ElectronMainFixtureTests.NEVER_PRINTED, ElectronMainFixtureTests.LIMIT, "The endless main"), AssertFailedException);
      const waited = Date.now() - begun;

      Assert.isTrue(failure.message.startsWith(`The endless main did not print "${ElectronMainFixtureTests.NEVER_PRINTED}" within 1 seconds: it still ran. `), failure.message);
      Assert.isTrue(waited >= ElectronMainFixtureTests.LIMIT - 50, String(waited));
      Assert.areEqual(process.platform === "darwin", failure.message.includes(`Electron's processes at the limit, the main one ${String(started.process.pid)}:`), failure.message);
    }
    finally {
      started.process.kill("SIGKILL");
    }
  }

  @TestMethod
  public async failsWaitingForErrorsOnceTheMainExitsSayingItsExitCodeAndItsErrorsAsync(): Promise<void> {
    const started = ElectronMainFixture.start("exiting-main.fixture.js", ["--no-sandbox", "--ozone-platform=headless"]);
    try {
      const failure = await Assert.throwsAsync(() => started.waitForErrorsAsync(ElectronMainFixtureTests.NEVER_PRINTED, ElectronMainFixtureTests.READY_LIMIT, "The exiting main"),
        AssertFailedException);

      Assert.isTrue(failure.message.startsWith(`The exiting main did not print "${ElectronMainFixtureTests.NEVER_PRINTED}" within 20 seconds: it exited with code 3. `), failure.message);
      Assert.isTrue(failure.message.includes("exiting main started"), failure.message);
    }
    finally {
      started.process.kill("SIGKILL");
    }
  }

  @TestMethod
  public async failsWaitingForErrorsOnceTheMainIsKilledSayingItsSignalAsync(): Promise<void> {
    const started = ElectronMainFixture.start("endless-main.fixture.js", ["--no-sandbox", "--ozone-platform=headless"]);
    try {
      await started.waitForErrorsAsync(ElectronMainFixtureTests.STARTED, ElectronMainFixtureTests.READY_LIMIT, "The endless main");
      started.process.kill("SIGKILL");

      const failure = await Assert.throwsAsync(() => started.waitForErrorsAsync(ElectronMainFixtureTests.NEVER_PRINTED, ElectronMainFixtureTests.READY_LIMIT, "The endless main"),
        AssertFailedException);

      Assert.isTrue(failure.message.startsWith(`The endless main did not print "${ElectronMainFixtureTests.NEVER_PRINTED}" within 20 seconds: it exited on SIGKILL. `),
        failure.message);
    }
    finally {
      started.process.kill("SIGKILL");
    }
  }

  @TestMethod
  public async waitsForErrorsAlreadyPrintedWithoutWaitingAsync(): Promise<void> {
    const started = ElectronMainFixture.start("endless-main.fixture.js", ["--no-sandbox", "--ozone-platform=headless"]);
    try {
      await started.waitForErrorsAsync(ElectronMainFixtureTests.READY, ElectronMainFixtureTests.READY_LIMIT, "The endless main");
      const begun = Date.now();

      await started.waitForErrorsAsync(ElectronMainFixtureTests.READY, ElectronMainFixtureTests.LIMIT, "The endless main");
      const waited = Date.now() - begun;

      Assert.isTrue(waited < ElectronMainFixtureTests.LIMIT, String(waited));
    }
    finally {
      started.process.kill("SIGKILL");
    }
  }
}
