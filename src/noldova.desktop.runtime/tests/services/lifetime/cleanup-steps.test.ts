/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { CleanupSteps } from "../../../src/services/lifetime/cleanup-steps.js";
import { UnreadableErrorFixture } from "../../fixtures/unreadable-error.fixture.js";

@TestClass
export class CleanupStepsTests {
  @TestMethod
  public async runsEachStepWithoutALogAndThrowsTheOneThatFailed(): Promise<void> {
    const ran: string[] = [];
    const steps = new CleanupSteps(null);

    await steps.runAsync(() => Promise.reject(new Error("The first step failed.")));
    await steps.runAsync(() => ran.push("second"));

    const failure = Assert.throws(() => steps.complete(), Error);
    Assert.areEqual("The first step failed.,second", [failure.message, ...ran].join(","));
  }

  @TestMethod
  public async throwsEveryFailureTogetherWhenMoreThanOneStepFailed(): Promise<void> {
    const steps = new CleanupSteps(null);

    await steps.runAsync(() => Promise.reject(new Error("The first step failed.")));
    await steps.runAsync(() => Promise.reject(new Error("The second step failed.")));

    const failure = Assert.throws(() => steps.complete(), AggregateError);
    Assert.areEqual("2 steps of the runtime's stop failed.|Error: The first step failed.|Error: The second step failed.",
      [failure.message, ...failure.errors.map(String)].join("|"));
  }

  @TestMethod
  public async runsTheNextStepAfterAFailureItCannotDescribeAndKeepsThatFailure(): Promise<void> {
    const ran: string[] = [];
    const error = new UnreadableErrorFixture("The first step failed.");
    const steps = new CleanupSteps({ writeLine: t => ran.push(t) });

    await steps.runAsync(() => Promise.reject(error));
    await steps.runAsync(() => ran.push("second"));

    Assert.areEqual(error, Assert.throws(() => steps.complete(), UnreadableErrorFixture));
    Assert.areEqual("an error the runtime cannot describe,second", ran.join(","));
  }

  @TestMethod
  public async runsTheNextStepAfterAFailureItsLogCannotTakeAndKeepsBothFailures(): Promise<void> {
    const ran: string[] = [];
    const steps = new CleanupSteps({ writeLine: () => { throw new Error("The log cannot be written."); } });

    await steps.runAsync(() => Promise.reject(new Error("The first step failed.")));
    await steps.runAsync(() => ran.push("second"));

    const failure = Assert.throws(() => steps.complete(), AggregateError);
    Assert.areEqual("Error: The first step failed.|Error: The log cannot be written.|second", [...failure.errors.map(String), ...ran].join("|"));
  }
}
