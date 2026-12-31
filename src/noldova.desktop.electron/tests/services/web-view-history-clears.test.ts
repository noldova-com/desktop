/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewHistoryClears } from "../../src/services/web-view-history-clears.js";

@TestClass
export class WebViewHistoryClearsTests {
  @TestMethod
  public async tellsOfAClearThatRunsAndOfOneThatEndedOrFailedSinceTheMark(): Promise<void> {
    const clears = new WebViewHistoryClears();
    const cleared = Promise.withResolvers<string>();
    const first = clears.mark;
    const running = clears.clearAsync(() => cleared.promise);
    const second = clears.mark;
    const seen = [clears.isUnchangedSince(first), clears.isUnchangedSince(second)];
    cleared.resolve("done");
    const answer = await running;
    seen.push(clears.isUnchangedSince(second), clears.isUnchangedSince(clears.mark));
    const third = clears.mark;
    await Assert.throwsAsync(() => clears.clearAsync(() => Promise.reject(new RangeError("The profile is gone."))), RangeError);
    seen.push(clears.isUnchangedSince(third), clears.isUnchangedSince(clears.mark));

    Assert.areEqual("done", answer);
    Assert.areEqual("false,false,false,true,false,true", seen.join(","));
  }

  @TestMethod
  public async startsAClearAtOnceWhenNothingHoldsItAndAfterEveryHoldOtherwiseAlsoAfterOneThatFails(): Promise<void> {
    const clears = new WebViewHistoryClears();
    const [one, other] = [Promise.withResolvers<boolean>(), Promise.withResolvers<boolean>()];
    const order: string[] = [];
    const clearAsync = (name: string): Promise<void> => clears.clearAsync(() => {
      order.push(name);
      return Promise.resolve();
    });

    void clearAsync("free");
    order.push("after free");
    const failing = Assert.throwsAsync(() => clears.holdAsync(() => one.promise), RangeError);
    const holding = clears.holdAsync(() => other.promise);
    const held = clearAsync("held");
    one.reject(new RangeError("The write failed."));
    await failing;
    order.push("one ended");
    other.resolve(true);
    order.push(String(await holding));
    await held;

    Assert.areEqual("free,after free,one ended,true,held", order.join(","));
  }
}
