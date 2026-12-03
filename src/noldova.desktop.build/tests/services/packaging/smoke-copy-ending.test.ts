/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { PassThrough } from "node:stream";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { Resources } from "../../../src/resources.js";
import { SmokeCopyEnding } from "../../../src/services/packaging/smoke-copy-ending.js";
import { CountedSmokeCopyFixture } from "../../fixtures/counted-smoke-copy.fixture.js";
import { PausedClockFixture } from "../../fixtures/paused-clock.fixture.js";

@TestClass
export class SmokeCopyEndingTests {
  @TestMethod
  public async givesUpOnACopyThatStaysAfterACheckBeforeItsFirstPauseAndOneAfterEachOfItsPollsAsync(): Promise<void> {
    const copy = new CountedSmokeCopyFixture(Number.MAX_SAFE_INTEGER);
    const ending = new SmokeCopyEnding(new PassThrough(), () => Promise.resolve("log tail"));

    const error = await PausedClockFixture.withoutPausesAsync(() => Assert.throwsAsync(() => ending.requireAsync(copy, Resources.smokeMomentStopped, "runtime.log"), BuildException),
      Resources.smokePollInterval);

    Assert.areEqual(Resources.formatSmokeCopyLingered(Resources.smokeMomentStopped, copy.items, "log tail"), error.message);
    Assert.areEqual(Resources.smokeKillPolls + 1, copy.checks);
  }

  @TestMethod
  public async reportsACopyThatEndsOnItsLastCheckAsEndedAsync(): Promise<void> {
    const copy = new CountedSmokeCopyFixture(Resources.smokeKillPolls);
    const output = new PassThrough();

    await PausedClockFixture.withoutPausesAsync(() => new SmokeCopyEnding(output, () => Promise.resolve(String.empty)).requireAsync(copy, Resources.smokeMomentStopped, "runtime.log"),
      Resources.smokePollInterval);

    Assert.areEqual(Resources.formatSmokeCopyEnded(Resources.smokeMomentStopped), String(output.read()));
    Assert.areEqual(Resources.smokeKillPolls + 1, copy.checks);
  }
}
