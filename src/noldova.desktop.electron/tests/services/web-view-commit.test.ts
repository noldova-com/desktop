/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate as yieldTurn } from "node:timers/promises";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewCommit } from "../../src/services/web-view-commit.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";

@TestClass
export class WebViewCommitTests {
  @TestMethod
  public async holdsWhoAsksUntilThePageIsShownAnotherStartsOrTheTimeIsUp(): Promise<void> {
    const clock = new FakeClock();
    const commit = new WebViewCommit((t, signal) => clock.waitAsync(t, signal));
    const settled: string[] = [];
    const ask = (name: string): void => void commit.settleAsync().then(() => settled.push(name));
    const readAsync = async (): Promise<string> => {
      await yieldTurn();
      return settled.join(",");
    };

    commit.end();
    ask("before");
    const before = await readAsync();
    commit.start();
    ask("shown");
    const held = await readAsync();
    commit.end();
    const shown = await readAsync();
    commit.start();
    ask("replaced");
    commit.start();
    ask("late");
    const replaced = await readAsync();
    clock.advance(249);
    const early = await readAsync();
    clock.advance(1);

    Assert.areEqual("before|before|before,shown|before,shown,replaced|before,shown,replaced|before,shown,replaced,late",
      [before, held, shown, replaced, early, await readAsync()].join("|"));
    Assert.areEqual(0, clock.pending);
  }
}
