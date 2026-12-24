/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { subscribe, unsubscribe } from "node:diagnostics_channel";
import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { TestStepFixture } from "./test-step.fixture.js";
import { WaitFixture } from "./wait.fixture.js";

@TestClass
export class WaitFixtureTests {
  @TestMethod
  public async namesTheStepItWaitsForUntilTheConditionHolds(): Promise<void> {
    const events: string[] = [];
    const started = (message: unknown): void => {
      events.push(`started ${String(message)}`);
    };
    const ended = (message: unknown): void => {
      events.push(`ended ${String(message)}`);
    };
    let holds = false;
    subscribe(TestStepFixture.STARTED_CHANNEL, started);
    subscribe(TestStepFixture.ENDED_CHANNEL, ended);
    try {
      const waiting = WaitFixture.reachAsync("a program's exit", () => holds);
      await setImmediate();
      const before = events.join("|");
      holds = true;
      await waiting;

      Assert.areEqual("started a program's exit", before);
      Assert.areEqual("started a program's exit|ended a program's exit", events.join("|"));
    }
    finally {
      unsubscribe(TestStepFixture.STARTED_CHANNEL, started);
      unsubscribe(TestStepFixture.ENDED_CHANNEL, ended);
    }
  }
}
