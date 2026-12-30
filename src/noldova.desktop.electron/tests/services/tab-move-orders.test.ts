/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { MovingWindows } from "../fixtures/moving-windows.fixture.js";

@TestClass
export class TabMoveOrdersTests {
  @TestMethod
  @TestData("1", "give 0 1, take 1, save, answer", "sessions list save sessions", "main: , window-1: 2 1")
  @TestData("new", "give 0 new, save, answer", "sessions list save sessions", "main: , window-1: 2, new: 1")
  @TestData("1", "give 0 1, take 1, fail", "sessions list sessions", "main: 1, window-1: 2")
  @TestData("new", "give 0 new, fail", "sessions list sessions", "main: 1, window-1: 2")
  @TestData("1", "give 0 1, take 1, save, lose, save, answer", "sessions list save save sessions", "main: , window-1: 2 1")
  @TestData("new", "give 0 new, save, lose, save, answer", "sessions list save save sessions", "main: , window-1: 2, new: 1")
  @TestData("1", "give 0 1, take 1, lose, save, answer", "sessions list save sessions", "main: , window-1: 2 1")
  @TestData("1", "give 0 1, take 1, save, lose, fail", "sessions list save sessions", "main: , window-1: 2 1")
  @TestData("1", "give 0 1, take 1, lose, fail", "sessions list sessions", "main: 1, window-1: 2")
  @TestData("1", "give 0 1, take 1, save, answer, save, save, give 1 0 all, take 0, save, answer", "sessions list save sessions save save sessions list save sessions", "main: 2 1, window-1: ")
  @TestData("1", "give 0 1, take 1, save, answer, save, save, give 1 0 all, take 0, fail", "sessions list save sessions save save sessions list sessions", "main: , window-1: 2 1")
  @TestData("list", "give 0 new", "sessions list sessions", "main: 1, window-1: 2")
  public async keepsEveryTabWithItsSessionInOneListedWindowWhereverTheAppEnds(way: string, steps: string, ends: string, shown: string): Promise<void> {
    await TabMoveOrdersTests.runAsync(async () => {
      const windows = await MovingWindows.createAsync(2, true);
      if (way === "list")
        windows.listStore.writeFailure = new Error("The disk is full.");
      for (const step of steps.split(", ")) {
        await windows.runAsync(step);
        if (step === "lose") {
          mock.timers.tick(500);
          await windows.runAsync("wait");
        }
      }

      Assert.areEqual(ends.split(" ").map(t => `${t}: whole`).join(", "), windows.ends.join(", "));
      Assert.areEqual(shown, windows.describeTabs());
    });
  }

  @TestMethod
  @TestData(2, false, 6)
  @TestData(2, true, 5)
  @TestData(3, false, 5)
  public async keepsEveryTabInExactlyOneWindowInEveryOrderOfAFewSteps(count: number, opensNew: boolean, length: number): Promise<void> {
    const problems: string[] = [];
    const walkAsync = async (steps: readonly string[]): Promise<void> => {
      const windows = await MovingWindows.createAsync(count, opensNew);
      for (const step of steps)
        await windows.runAsync(step);
      const next = windows.steps;
      if (steps.length === length || next.length === 0) {
        await TabMoveOrdersTests.endAsync(windows, steps, problems);
        return;
      }
      for (const step of next)
        if (problems.length === 0)
          await walkAsync([...steps, step]);
    };

    await TabMoveOrdersTests.runAsync(() => walkAsync([opensNew ? "give 0 new" : "give 0 1"]));

    Assert.areEqual("", problems.join("\n"));
  }

  @TestMethod
  @TestData(2, 1)
  @TestData(3, 2)
  @TestData(3, 3)
  public async keepsEveryTabInExactlyOneWindowOnLongWays(count: number, seed: number): Promise<void> {
    const problems: string[] = [];
    await TabMoveOrdersTests.runAsync(async () => {
      let state = seed;
      for (let way = 0; way < 200 && problems.length === 0; way++) {
        const windows = await MovingWindows.createAsync(count, true);
        const steps: string[] = [];
        while (steps.length < 40) {
          state = (state * 48_271) % 2_147_483_647;
          const step = windows.steps[state % windows.steps.length];
          Assert.isDefined(step);
          steps.push(step);
          await windows.runAsync(step);
        }
        await TabMoveOrdersTests.endAsync(windows, steps, problems);
      }
    });

    Assert.areEqual("", problems.join("\n"));
  }

  private static async runAsync(act: () => Promise<void>): Promise<void> {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      await act();
    }
    finally {
      mock.timers.reset();
    }
  }

  private static async endAsync(windows: MovingWindows, steps: readonly string[], problems: string[]): Promise<void> {
    await windows.endAsync();
    const shown = windows.describeShown();
    problems.push(...[...windows.problems.map(t => `the app ends after ${t}`), ...shown === "whole" ? [] : [`at the end ${shown}`]].map(t => `${steps.join(", ")}: ${t}`));
  }
}
