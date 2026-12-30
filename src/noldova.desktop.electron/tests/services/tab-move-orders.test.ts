/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { MovingWindows } from "../fixtures/moving-windows.fixture.js";

@TestClass
export class TabMoveOrdersTests {
  @TestMethod
  @TestData(2, false, 6)
  @TestData(2, true, 5)
  @TestData(3, false, 5)
  public async keepsEveryTabInExactlyOneWindowInEveryOrderOfAFewSteps(count: number, opensNew: boolean, length: number): Promise<void> {
    const problems: string[] = [];
    const walkAsync = async (steps: readonly string[]): Promise<void> => {
      const next = await TabMoveOrdersTests.checkAsync(count, opensNew, steps, problems);
      if (steps.length < length && problems.length === 0)
        for (const step of next)
          await walkAsync([...steps, step]);
    };

    await walkAsync([opensNew ? "give 0 new" : "give 0 1"]);

    Assert.areEqual("", problems.join("\n"));
  }

  @TestMethod
  @TestData(2, 1)
  @TestData(3, 2)
  @TestData(3, 3)
  public async keepsEveryTabInExactlyOneWindowOnLongWays(count: number, seed: number): Promise<void> {
    const problems: string[] = [];
    let state = seed;
    for (let way = 0; way < 400 && problems.length === 0; way++) {
      const windows = new MovingWindows(count, true);
      const steps: string[] = [];
      while (steps.length < 24 && problems.length === 0) {
        state = (state * 48_271) % 2_147_483_647;
        const step = windows.steps[state % windows.steps.length];
        Assert.isDefined(step);
        steps.push(step);
        await windows.runAsync(step);
        TabMoveOrdersTests.note(problems, steps, "after a crash", await windows.describeAfterCrashAsync());
      }
      await windows.endAsync();
      TabMoveOrdersTests.note(problems, steps, "at the end", windows.describeShown());
    }

    Assert.areEqual("", problems.join("\n"));
  }

  private static async checkAsync(count: number, opensNew: boolean, steps: readonly string[], problems: string[]): Promise<readonly string[]> {
    const windows = new MovingWindows(count, opensNew);
    for (const step of steps)
      await windows.runAsync(step);
    const next = windows.steps;
    TabMoveOrdersTests.note(problems, steps, "after a crash", await windows.describeAfterCrashAsync());
    await windows.endAsync();
    TabMoveOrdersTests.note(problems, steps, "at the end", windows.describeShown());
    TabMoveOrdersTests.note(problems, steps, "after a crash at the end", await windows.describeAfterCrashAsync());
    return next;
  }

  private static note(problems: string[], steps: readonly string[], time: string, found: string): void {
    if (found !== "whole")
      problems.push(`${steps.join(", ")}: ${found} ${time}`);
  }
}
