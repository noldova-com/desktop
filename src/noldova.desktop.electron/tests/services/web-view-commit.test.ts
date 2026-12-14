/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate as yieldTurn } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewCommit } from "../../src/services/web-view-commit.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";

@TestClass
export class WebViewCommitTests {
  @TestMethod
  public async holdsWhoAsksUntilThePageIsShownAndSaysItIsntOnceAnotherStartsOrTheTimeIsUp(): Promise<void> {
    const clock = new FakeClock();
    const commit = new WebViewCommit((t, signal) => clock.waitAsync(t, signal));
    const settled: string[] = [];
    const ask = (name: string): void => void commit.isShownAsync().then(isShown => settled.push(`${name} ${isShown}`));
    const readAsync = async (): Promise<string> => {
      await yieldTurn();
      return settled.splice(0).join(",");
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
    ask("after");
    const late = await readAsync();
    commit.end();
    ask("shown late");

    Assert.areEqual(["before true", String.empty, "shown true", "replaced false", String.empty, "late false,after false", "shown late true"].join("|"),
      [before, held, shown, replaced, early, late, await readAsync()].join("|"));
    Assert.areEqual(0, clock.pending);
  }
}
