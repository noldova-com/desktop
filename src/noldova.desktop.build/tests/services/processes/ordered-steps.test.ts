/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { OrderedSteps } from "../../../src/services/processes/ordered-steps.js";

@TestClass
export class OrderedStepsTests {
  @TestMethod
  public async runsNoMoreThanTheLimitAtOnceAndFinishesInOrderAsync(): Promise<void> {
    const finished: string[] = [];
    const last = Promise.withResolvers<undefined>();
    let running = 0;
    let most = 0;

    await OrderedSteps.runAsync(["waits for the last", "second", "third", "last"], 2, async t => {
      running++;
      most = Math.max(most, running);
      if (t === "last")
        last.resolve(undefined);
      await (t === "waits for the last" ? last.promise : Promise.resolve());
      running--;
    }, t => finished.push(t));

    Assert.areEqual("waits for the last|second|third|last", finished.join("|"));
    Assert.areEqual(2, most);
  }

  @TestMethod
  public async startsNothingMoreAfterAFailureAndThrowsTheFirstInOrderAsync(): Promise<void> {
    const started: string[] = [];
    const finished: string[] = [];
    const gate = Promise.withResolvers<undefined>();

    const error = await Assert.throwsAsync(() => OrderedSteps.runAsync(["passes", "fails late", "fails first", "never starts"], 2, async t => {
      started.push(t);
      if (t === "passes")
        return;
      if (t === "fails late")
        await gate.promise;
      else
        gate.resolve(undefined);
      throw new BuildException(t);
    }, t => finished.push(t)), BuildException);

    Assert.areEqual("fails late", error.message);
    Assert.areEqual("passes|fails late|fails first", started.join("|"));
    Assert.areEqual("passes", finished.join("|"));
  }

  @TestMethod
  public async doesNothingWithoutItemsAsync(): Promise<void> {
    const finished: string[] = [];

    await OrderedSteps.runAsync<string>([], 4, () => Promise.reject(new BuildException("unexpected")), t => finished.push(t));

    Assert.areEqual(0, finished.length);
  }
}
