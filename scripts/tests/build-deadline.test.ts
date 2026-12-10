/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { BuildDeadline } from "../build-deadline.ts";
import { Resources } from "../resources.ts";

class StepClock {
  private time: number = 1000;

  public now(): number {
    return this.time;
  }

  public pass(milliseconds: number): void {
    this.time += milliseconds;
  }
}

describe("BuildDeadline", () => {
  it("limits a CI build to its minutes, counting down what is left and never giving a timeout below one millisecond", () => {
    const clock = new StepClock();
    const deadline = BuildDeadline.fromEnvironment({ [Resources.ciVariable]: Resources.ciVariableSet }, () => clock.now());
    const limit = Resources.buildTimeLimitMinutes * Resources.millisecondsPerMinute;
    const first = [deadline.minutes, deadline.remaining(), deadline.isPast()];
    clock.pass(limit - 5);
    const near = [deadline.remaining(), deadline.isPast()];
    clock.pass(5);
    const past = [deadline.remaining(), deadline.isPast()];

    assert.deepEqual([first, near, past], [[Resources.buildTimeLimitMinutes, limit, false], [5, false], [Resources.buildLeastTimeout, true]]);
  });

  it("leaves a build outside CI without a limit", () => {
    const outside = [BuildDeadline.fromEnvironment({}), BuildDeadline.fromEnvironment({ [Resources.ciVariable]: "false" }), new BuildDeadline(null)];

    assert.deepEqual(outside.map(t => [t.minutes, t.remaining(), t.isPast()]), [[null, undefined, false], [null, undefined, false], [null, undefined, false]]);
  });

  it("names the limit and the step the build was on when it runs out of time", () => {
    assert.match(Resources.formatBuildOutOfTime(15),
      /^::error::The build ran past its 15-minute limit and was stopped; the last "Building".*names its step\.\r?\n$/u);
  });
});
