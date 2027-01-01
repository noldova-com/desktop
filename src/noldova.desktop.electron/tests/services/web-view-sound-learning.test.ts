/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { WebViewSoundLearning } from "../../src/services/web-view-sound-learning.js";

class LearningHarness {
  private readonly waits: { readonly end: number; readonly signal: AbortSignal; readonly resolve: () => void }[] = [];
  private time: number = 0;
  public readonly learned: string[] = [];
  public readonly learning: WebViewSoundLearning = new WebViewSoundLearning(t => this.learned.push(t), (milliseconds, signal) => new Promise((resolve, reject) => {
    signal.addEventListener("abort", () => reject(new Error("Aborted.")), { once: true });
    this.waits.push({ end: this.time + milliseconds, signal, resolve });
  }), () => this.time);

  public async passAsync(milliseconds: number): Promise<string> {
    this.time += milliseconds;
    for (const wait of this.waits)
      if (wait.end <= this.time && !wait.signal.aborted)
        wait.resolve();
    await new Promise(resolve => setImmediate(resolve));
    return this.learned.join("|");
  }
}

@TestClass
export class WebViewSoundLearningTests {
  private static readonly SITE: string = "https://example.com/watch";

  @TestMethod
  public async learnsASiteOnceAfterSevenSecondsOfSoundInAllSincePress(): Promise<void> {
    const harness = new LearningHarness();
    harness.learning.start(WebViewSoundLearningTests.SITE);
    harness.learning.noteHeard(true);

    await harness.passAsync(4_000);
    harness.learning.noteHeard(false);
    await harness.passAsync(60_000);
    harness.learning.noteHeard(true);
    const before = await harness.passAsync(2_999);
    const after = await harness.passAsync(1);
    harness.learning.noteHeard(true);
    const later = await harness.passAsync(60_000);

    Assert.areEqual("", before);
    Assert.areEqual(WebViewSoundLearningTests.SITE, after);
    Assert.areEqual(WebViewSoundLearningTests.SITE, later);
  }

  @TestMethod
  public async countsNothingBeforeThePressOrAfterTheStop(): Promise<void> {
    const harness = new LearningHarness();
    harness.learning.noteHeard(true);
    await harness.passAsync(60_000);
    harness.learning.start(WebViewSoundLearningTests.SITE);
    harness.learning.noteHeard(true);
    await harness.passAsync(6_999);

    harness.learning.stop();
    harness.learning.noteHeard(true);

    Assert.areEqual("", await harness.passAsync(60_000));
  }

  @TestMethod
  public async countsFromZeroWhenItStartsAgainAndStaysStoppedWithoutAPage(): Promise<void> {
    const harness = new LearningHarness();
    harness.learning.startAgain(() => true);
    harness.learning.noteHeard(true);
    const none = await harness.passAsync(60_000);
    harness.learning.start(WebViewSoundLearningTests.SITE);
    harness.learning.noteHeard(true);
    await harness.passAsync(6_999);

    harness.learning.startAgain(t => t === WebViewSoundLearningTests.SITE);
    harness.learning.noteHeard(true);
    const again = await harness.passAsync(6_999);

    Assert.areEqual("|", [none, again].join("|"));
    Assert.areEqual(WebViewSoundLearningTests.SITE, await harness.passAsync(1));
  }

  @TestMethod
  public async learnsNothingFromAWaitThatEndsAsItStops(): Promise<void> {
    const learned: string[] = [];
    let end: () => void = () => undefined;
    const learning = new WebViewSoundLearning(t => learned.push(t), () => new Promise(resolve => end = resolve), () => 0);
    learning.start(WebViewSoundLearningTests.SITE);
    learning.noteHeard(true);

    end();
    learning.stop();
    await new Promise(resolve => setImmediate(resolve));

    Assert.areEqual(0, learned.length);
  }
}
