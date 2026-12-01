/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, AssertFailedException, TestClass, TestMethod } from "@noldova/context.testing";

import { ElectronMainFixture } from "./electron-main.fixture.js";

@TestClass
export class ElectronMainFixtureTests {
  private static readonly READY: string = "endless main ready";
  private static readonly LIMIT: number = 1_000;

  @TestMethod
  public async failsAtTheLimitSayingTheMainStillRanWithBothPipesOpenAndItsErrorsAsync(): Promise<void> {
    const started = ElectronMainFixture.start("endless-main.fixture.js", ["--no-sandbox", "--ozone-platform=headless"]);
    try {
      const ready = Promise.withResolvers<boolean>();
      started.process.stderr?.on("data", () => {
        if (started.text.errors.includes(ElectronMainFixtureTests.READY))
          ready.resolve(true);
      });
      Assert.isTrue(await Promise.race([ready.promise, started.exited.then(() => false)]), started.text.errors);
      const begun = Date.now();

      const failure = await Assert.throwsAsync(() => started.endAsync(ElectronMainFixtureTests.LIMIT, "The endless main"), AssertFailedException);
      const waited = Date.now() - begun;

      Assert.isTrue(failure.message.startsWith("The endless main did not end within 1 seconds: it still ran, its output pipe was still open, and its error pipe was still open. "), failure.message);
      Assert.isTrue(failure.message.includes(ElectronMainFixtureTests.READY), failure.message);
      Assert.isTrue(waited >= ElectronMainFixtureTests.LIMIT - 50 &&waited < ElectronMainFixtureTests.LIMIT * 5, String(waited));
    }
    finally {
      started.process.kill("SIGKILL");
    }
  }
}
