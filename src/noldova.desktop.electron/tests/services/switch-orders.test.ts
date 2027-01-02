/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { SwitchingWindows } from "../fixtures/switching-windows.fixture.js";

@TestClass
export class SwitchOrdersTests {
  @TestMethod
  @TestData("off 0", 7)
  @TestData("on 0", 7)
  public async startsATurnOnlyOnceEveryOpenWindowAppliedTheOneBeforeInEveryOrderOfAFewSteps(opening: string, length: number): Promise<void> {
    const windows = await SwitchingWindows.startAsync();
    const problems: string[] = [];
    const left: (readonly string[])[] = [[opening]];
    let count = 0;
    for (let first = left.pop(); !Object.isUndefined(first) && problems.length === 0; first = left.pop()) {
      const steps: string[] = [];
      for (const step of first) {
        steps.push(step);
        await windows.runAsync(step);
      }
      while (steps.length < length) {
        const [step, ...rest] = windows.steps;
        Assert.isDefined(step);
        left.push(...rest.map(t => [...steps, t]));
        steps.push(step);
        await windows.runAsync(step);
      }
      await windows.endAsync();
      problems.push(...windows.takeProblems().map(t => `${steps.join(", ")}: ${t}`));
      count++;
    }

    Assert.areEqual("", problems.join("\n"));
    Assert.isTrue(count > 100);
  }
}
