/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewFrameCommits } from "../../src/services/web-view-frame-commits.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";

@TestClass
export class WebViewFrameCommitsTests {
  @TestMethod
  public async holdsOnlyTheFrameThatMovesUntilItsDocumentOrThePagesIsShownAndSaysItIsntAtTheLimit(): Promise<void> {
    const clock = new FakeClock();
    const commits = new WebViewFrameCommits((t, signal) => clock.waitAsync(t, signal));

    const still = await commits.isShownAsync(1);
    commits.start(1, [1, 2]);
    commits.start(2, [1, 2]);
    const first = commits.isShownAsync(1);
    const second = commits.isShownAsync(2);
    const other = await commits.isShownAsync(3);
    commits.end(1);
    commits.end(3);
    const shown = await first;
    commits.clear();
    const cleared = await second;
    commits.start(1, [1]);
    clock.advance(250);
    const late = [await commits.isShownAsync(1), await commits.isShownAsync(1)];
    commits.end(1);

    Assert.areEqual("true,true,true,true,false,false,true", [still, other, shown, cleared, ...late, await commits.isShownAsync(1)].join(","));
    Assert.areEqual(0, clock.pending);
  }

  @TestMethod
  public async letsGoOfAFrameThatIsGoneOnceAnotherMovesAndKeepsOneThatIsStillThereAndUnknown(): Promise<void> {
    const clock = new FakeClock();
    const commits = new WebViewFrameCommits((t, signal) => clock.waitAsync(t, signal));

    commits.start(1, [1, 2]);
    commits.start(2, [1, 2]);
    clock.advance(250);
    const before = [await commits.isShownAsync(1), await commits.isShownAsync(2)];
    commits.start(3, [2, 3]);
    const after = [await commits.isShownAsync(1), await commits.isShownAsync(2)];
    commits.clear();

    Assert.areEqual("false,false,true,false", [...before, ...after].join(","));
    Assert.areEqual(0, clock.pending);
  }
}
