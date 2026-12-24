/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate } from "node:timers/promises";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { QuitChoice, UpdateWorkQuestion } from "@noldova/desktop.electron";

import { FakeQuitPrompt } from "../fixtures/fake-quit-prompt.fixture.js";

interface IAsked {
  readonly choice: Promise<QuitChoice>;
}

@TestClass
export class UpdateWorkQuestionTests {
  private readonly waits: PromiseWithResolvers<void>[] = [];
  private readonly prompt: FakeQuitPrompt = new FakeQuitPrompt();
  private readonly reads: (readonly string[] | Error)[] = [];
  private searches: number = 0;

  @TestMethod
  public async goesOnWhenThePersonStopsTheWorkAndIgnoresOtherAnswers(): Promise<void> {
    const question = this.create();
    const stranger = new FakeQuitPrompt();
    const before = question.choice;

    const asked = await this.askAsync(question, ["A reply (/data/one)"]);
    const answers = [question.answer(stranger, QuitChoice.Stop), question.answer(this.prompt, "Later"), question.answer(this.prompt, QuitChoice.Stop), question.answer(this.prompt, QuitChoice.Cancel)];

    Assert.isNull(before);
    Assert.areEqual(QuitChoice.Stop, await asked.choice);
    Assert.areEqual(QuitChoice.Stop, question.choice);
    Assert.areEqual(JSON.stringify([false, false, true, false]), JSON.stringify(answers));
    Assert.areEqual(JSON.stringify(["A reply (/data/one) update", "none"]), JSON.stringify(this.prompt.shown));
  }

  @TestMethod
  public async cancelsWhenThePersonCancelsOrNoWindowCanAsk(): Promise<void> {
    const cancelled = this.create();
    const asked = await this.askAsync(cancelled, ["A reply (/data/one)"]);
    cancelled.answer(this.prompt, QuitChoice.Cancel);
    this.prompt.canShow = false;

    const unasked = await this.askAsync(this.create(), ["A reply (/data/one)"]);
    const windowless = await this.askAsync(new UpdateWorkQuestion(() => Promise.resolve(null)), ["A reply (/data/one)"]);

    Assert.areEqual(QuitChoice.Cancel, await asked.choice);
    Assert.areEqual(QuitChoice.Cancel, await unasked.choice);
    Assert.areEqual(QuitChoice.Cancel, await windowless.choice);
    Assert.areEqual(JSON.stringify(["A reply (/data/one) update", "none", "A reply (/data/one) update"]), JSON.stringify(this.prompt.shown));
  }

  @TestMethod
  public async cancelsWhenItsWindowClosesAndIgnoresAnotherWindowClosing(): Promise<void> {
    const question = this.create();
    const asked = await this.askAsync(question, ["A reply (/data/one)"]);

    question.dismiss(new FakeQuitPrompt());
    const shownBefore = this.prompt.shown.length;
    question.dismiss(this.prompt);
    question.dismiss(this.prompt);

    Assert.areEqual(QuitChoice.Cancel, await asked.choice);
    Assert.areEqual(1, shownBefore);
    Assert.isFalse(question.answer(this.prompt, QuitChoice.Stop));
    Assert.areEqual(JSON.stringify(["A reply (/data/one) update", "none"]), JSON.stringify(this.prompt.shown));
  }

  @TestMethod
  public async readsTheWorkAgainOnEachChangeWhileThePersonWaitsAndStaysOpenOnceNoWorkIsLeft(): Promise<void> {
    const question = this.create();
    this.reads.push(["A reply (/data/one)", "A command (/data/two)"], []);
    const asked = await this.askAsync(question, ["A reply (/data/one)"]);

    const waits = question.answer(this.prompt, QuitChoice.Wait);
    const waitsAgain = question.answer(this.prompt, QuitChoice.Wait);
    await this.tickAsync();
    await this.tickAsync();

    Assert.areEqual(QuitChoice.Wait, await asked.choice);
    Assert.areEqual(QuitChoice.Wait, question.choice);
    Assert.isTrue(waits);
    Assert.isFalse(waitsAgain);
    Assert.areEqual(JSON.stringify([
      "A reply (/data/one) update", "A reply (/data/one) waiting update", "A reply (/data/one)+A command (/data/two) waiting update"
    ]), JSON.stringify(this.prompt.shown));
    Assert.areEqual(0, this.waits.length);
  }

  @TestMethod
  public async goesOnWaitingWithTheNewWorkWhenItAsksAgainAndLeavesTheWindowOnceWithdrawn(): Promise<void> {
    const question = this.create();
    const first = await this.askAsync(question, ["A reply (/data/one)"]);
    question.answer(this.prompt, QuitChoice.Wait);
    await this.tickAsync();
    await first.choice;

    const second = await this.askAsync(question, ["A command (/data/one)"]);
    await this.tickAsync();
    const answered = await second.choice;
    question.withdraw();
    question.withdraw();

    Assert.areEqual(QuitChoice.Wait, answered);
    Assert.isFalse(question.answer(this.prompt, QuitChoice.Stop));
    Assert.areEqual(1, this.searches);
    Assert.areEqual(JSON.stringify([
      "A reply (/data/one) update", "A reply (/data/one) waiting update", "A command (/data/one) waiting update", "none"
    ]), JSON.stringify(this.prompt.shown));
  }

  @TestMethod
  public async keepsAChoiceMadeAfterTheWaitForTheNextTimeItAsks(): Promise<void> {
    const question = this.create();
    const first = await this.askAsync(question, ["A reply (/data/one)"]);
    question.answer(this.prompt, QuitChoice.Wait);
    await this.tickAsync();
    await first.choice;

    const stopped = question.answer(this.prompt, QuitChoice.Stop);
    const second = await this.askAsync(question, ["A command (/data/one)"]);

    Assert.isTrue(stopped);
    Assert.areEqual(QuitChoice.Stop, await second.choice);
    Assert.areEqual("none", this.prompt.shown.at(-1));
  }

  @TestMethod
  public async stopsWaitingWhenThePersonCancelsMeanwhile(): Promise<void> {
    const question = this.create();
    const asked = await this.askAsync(question, ["A reply (/data/one)"]);
    question.answer(this.prompt, QuitChoice.Wait);

    question.answer(this.prompt, QuitChoice.Cancel);
    await setImmediate();

    Assert.areEqual(QuitChoice.Cancel, await asked.choice);
    Assert.areEqual(0, this.waits.length);
    Assert.areEqual(0, this.reads.length);
  }

  @TestMethod
  public async stopsWaitingWithoutShowingTheListAgainWhenThePersonCancelsDuringARead(): Promise<void> {
    const read = Promise.withResolvers<readonly string[]>();
    const question = this.create();
    const asked = await this.askAsync(question, ["A reply (/data/one)"], () => read.promise);
    question.answer(this.prompt, QuitChoice.Wait);
    await this.tickAsync();

    question.answer(this.prompt, QuitChoice.Cancel);
    read.resolve(["A reply (/data/one)"]);
    await setImmediate();

    Assert.areEqual(QuitChoice.Cancel, await asked.choice);
    Assert.areEqual(JSON.stringify(["A reply (/data/one) update", "A reply (/data/one) waiting update", "none"]), JSON.stringify(this.prompt.shown));
    Assert.areEqual(0, this.waits.length);
  }

  @TestMethod
  public async failsWhenTheWorkCannotBeReadWhileThePersonWaits(): Promise<void> {
    const question = this.create();
    this.reads.push(new Error("The runtime did not answer."));
    const asked = await this.askAsync(question, ["A reply (/data/one)"]);
    question.answer(this.prompt, QuitChoice.Wait);
    const failure = Assert.throwsAsync(() => asked.choice, Error);

    await this.tickAsync();

    Assert.areEqual("The runtime did not answer.", (await failure).message);
    Assert.areEqual("none", this.prompt.shown.at(-1));
    Assert.isFalse(question.answer(this.prompt, QuitChoice.Stop));
  }

  private async tickAsync(): Promise<void> {
    await setImmediate();
    this.waits.shift()?.resolve();
    await setImmediate();
  }

  private waitForChangeAsync(signal: AbortSignal): Promise<void> {
    const wait = Promise.withResolvers<void>();
    this.waits.push(wait);
    signal.addEventListener("abort", () => {
      if (this.waits.includes(wait))
        this.waits.splice(this.waits.indexOf(wait), 1);
      wait.reject(new Error("The question ended."));
    }, { once: true });
    return wait.promise;
  }

  private readAsync(): Promise<readonly string[]> {
    const read = this.reads.shift() ?? [];
    return read instanceof Error ? Promise.reject(read) : Promise.resolve(read);
  }

  private async askAsync(question: UpdateWorkQuestion, work: readonly string[], readWorkAsync: () => Promise<readonly string[]> = () => this.readAsync()): Promise<IAsked> {
    const choice = question.askAsync(work, readWorkAsync, t => this.waitForChangeAsync(t));
    await setImmediate();
    return { choice };
  }

  private create(): UpdateWorkQuestion {
    return new UpdateWorkQuestion(() => {
      this.searches += 1;
      return Promise.resolve(this.prompt);
    });
  }
}
