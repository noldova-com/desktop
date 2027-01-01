/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mock } from "node:test";
import { setImmediate } from "node:timers/promises";

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { QuitAnswer, WorkReport } from "@noldova/desktop.protocol";
import { QuitChoice, QuitCoordinator, QuitFlow, QuitRefusal, SaveFailure } from "@noldova/desktop.electron";

import { Condition } from "../fixtures/condition.fixture.js";
import { FakeQuitHost } from "../fixtures/fake-quit-host.fixture.js";
import { FakeQuitPrompt } from "../fixtures/fake-quit-prompt.fixture.js";

@TestClass
export class QuitFlowTests {
  private static readonly FAILURES: readonly SaveFailure[] = [new SaveFailure("Notes couldn't save", "The disk is full.")];

  @TestMethod
  @TestData("save", "QuitNow", "null", "ask,save,exit now")
  @TestData("save", "Cancel", "Stayed", "ask,save")
  @TestData("stop", "QuitNow", "null", "ask,save,stop IfIdle,exit now")
  @TestData("stop", "Cancel", "Stayed", "ask,save,stop IfIdle")
  public async letsThePersonEndAQuitThatWaitsForASaveOrTheRuntimeAndDropsItsLateAnswer(step: string, choice: string, answer: string, calls: string): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    const late = Promise.withResolvers<void>();
    host.watched.prompt = prompt;
    host[step === "save" ? "saving" : "stopping"] = late.promise;
    const flow = QuitFlowTests.create(host, null);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const quit = flow.quitAsync();
      await Condition.waitAsync(() => host.calls.at(-1) === (step === "save" ? "save" : "stop IfIdle"));
      mock.timers.tick(2_000);
      const taken = [flow.answer(new FakeQuitPrompt(), choice), flow.answer(prompt, choice)];
      const cause = await quit;
      late.resolve();
      await setImmediate();

      Assert.areEqual("false,true", taken.join(","));
      Assert.areEqual(answer, String(cause));
      Assert.areEqual(calls, host.calls.join(","));
      Assert.areEqual("notice Busy,none", prompt.shown.join(","));
      Assert.isFalse(flow.isQuitting || flow.answer(prompt, choice));
      Assert.isTrue(host.signals.every(t => t.aborted));
      Assert.areEqual(choice === "Cancel" ? 1 : 0, host.stays);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("changes", "null", "exit", "false,false")
  @TestData("QuitNow", "null", "exit now", "false,true")
  @TestData("Cancel", "Stayed", "", "false")
  public async asksAtOnceWhatWouldBeLostBeforeItExits(then: string, answer: string, end: string, asks: string): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    host.watched.prompt = prompt;
    host.lossesAfterAsks.push(["a 1"]);
    const flow = QuitFlowTests.create(host, null);

    const quit = flow.quitAsync();
    await Condition.waitAsync(() => prompt.shown.length === 1);
    if (then === "changes") {
      host.lossesAfterAsks.push([]);
      flow.refresh(prompt);
    }
    else
      flow.answer(prompt, then, 1);

    Assert.areEqual(answer, String(await quit));
    Assert.areEqual(["ask,save,stop IfIdle", end].filter(t => t.length > 0).join(","), host.calls.join(","));
    Assert.areEqual(`${asks} ${then === "Cancel" ? 1 : 0}`, `${host.lastAsks.join(",")} ${host.stays}`);
  }

  @TestMethod
  @TestData("Cancel", "Stayed", "", "true")
  @TestData("QuitNow", "null", "exit now", "true,true")
  @TestData("changes", "null", "exit now", "true,true")
  public async asksOnceMoreWhenQuitNowWouldLoseWhatItsQuestionDidNotName(then: string, answer: string, end: string, asks: string): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    host.watched.prompt = prompt;
    host.stopping = new Promise<void>(() => undefined);
    host.lossesAfterAsks.push(["a 1"]);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const flow = QuitFlowTests.create(host, null);
      const quit = flow.quitAsync();
      await Condition.waitAsync(() => host.calls.includes("stop IfIdle"));
      mock.timers.tick(2_000);
      flow.answer(prompt, QuitChoice.QuitNow, 1);
      await Condition.waitAsync(() => prompt.shown.length === 3);
      const isOpen = !host.calls.includes("exit now");
      if (then === "changes") {
        host.lossesAfterAsks.push([]);
        flow.refresh(prompt);
      }
      else
        flow.answer(prompt, then, 2);

      Assert.areEqual(answer, String(await quit));
      Assert.isTrue(isOpen);
      Assert.areEqual(["ask,save,stop IfIdle", end].filter(t => t.length > 0).join(","), host.calls.join(","));
      Assert.areEqual(`${asks} ${then === "Cancel" ? 1 : 0}`, `${host.lastAsks.join(",")} ${host.stays}`);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("save again")
  @TestData("stop again")
  public async letsThePersonEndAQuitThatWaitsAfterTheQuestionAboutWork(step: string): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    const asker = new QuitCoordinator(() => Promise.resolve(new WorkReport(["Indexing"], 1)));
    const flow = new QuitFlow(host, asker);
    const late = Promise.withResolvers<void>();
    host.watched.prompt = prompt;
    host.prompt = prompt;
    host.busy.push(true);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const quit = flow.quitAsync();
      await Condition.waitAsync(() => prompt.shown.length === 1);
      mock.timers.tick(10_000);
      const whileAsking = prompt.shown.join(",");
      host[step === "save again" ? "saving" : "stopping"] = late.promise;
      asker.answer(prompt, QuitChoice.Stop);
      await Condition.waitAsync(() => host.calls.at(-1) === (step === "save again" ? "save" : "stop StopWork"));
      mock.timers.tick(2_000);
      flow.answer(prompt, QuitChoice.Cancel);
      const cause = await quit;
      late.resolve();
      await setImmediate();

      Assert.areEqual("Indexing", whileAsking);
      Assert.areEqual(QuitAnswer.Stayed, cause);
      Assert.areEqual("Indexing,none,notice Busy,none", prompt.shown.join(","));
      Assert.isFalse(host.calls.includes("exit"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("save")
  @TestData("stop")
  public async takesItsNoticeAwayAndQuitsByItselfOnceTheRuntimeAnswersAndASecondQuitOpensNoOther(step: string): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    const late = Promise.withResolvers<void>();
    host.watched.prompt = prompt;
    host[step === "save" ? "saving" : "stopping"] = late.promise;
    const flow = QuitFlowTests.create(host, null);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const quit = flow.quitAsync();
      await Condition.waitAsync(() => host.calls.at(-1) === (step === "save" ? "save" : "stop IfIdle"));
      mock.timers.tick(2_000);
      const isSame = flow.quitAsync() === quit;
      mock.timers.tick(60_000);
      await setImmediate();
      const whileOpen = prompt.shown.join(",");
      late.resolve();
      const cause = await quit;

      Assert.isTrue(isSame);
      Assert.areEqual("notice Busy", whileOpen);
      Assert.isNull(cause);
      Assert.areEqual("notice Busy,none", prompt.shown.join(","));
      Assert.areEqual(0, host.watched.boxes.length);
      Assert.areEqual("ask,save,stop IfIdle,exit", host.calls.join(","));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("before", "null", "ask,save,exit now")
  @TestData("meanwhile", "null", "ask,save,exit now")
  @TestData("too early", "Stayed", "ask,save")
  @TestData("for a cancelled quit", "Stayed", "ask,save,ask,save")
  public async quitsNowByItselfOnlyForTheSystemsOwnShutdown(when: string, answer: string, calls: string): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    host.watched.prompt = prompt;
    host.saving = new Promise<void>(() => undefined);
    const flow = QuitFlowTests.create(host, null);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      if (when !== "meanwhile")
        flow.hurry();
      if (when === "too early")
        mock.timers.tick(60_000);
      if (when === "for a cancelled quit") {
        const cancelled = flow.quitAsync();
        await Condition.waitAsync(() => host.calls.length === 2);
        mock.timers.tick(2_000);
        flow.answer(prompt, QuitChoice.Cancel);
        await cancelled;
      }
      const started = host.calls.length;
      const quit = flow.quitAsync();
      await Condition.waitAsync(() => host.calls.length === started + 2);
      mock.timers.tick(2_000);
      if (when === "meanwhile")
        flow.hurry();
      mock.timers.tick(5_000);
      await setImmediate();
      flow.answer(prompt, QuitChoice.Cancel);

      Assert.areEqual(answer, String(await quit));
      Assert.areEqual(calls, host.calls.join(","));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async doesNotAskAboutWorkOnceThePersonEndedTheQuit(): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    const work = Promise.withResolvers<WorkReport | null>();
    let isRead = false;
    const flow = new QuitFlow(host, new QuitCoordinator(() => {
      isRead = true;
      return work.promise;
    }));
    host.watched.prompt = prompt;
    host.prompt = prompt;
    host.busy.push(true);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const quit = flow.quitAsync();
      await Condition.waitAsync(() => isRead);
      mock.timers.tick(2_000);
      flow.answer(prompt, QuitChoice.Cancel);
      await quit;
      work.resolve(new WorkReport(["Indexing"], 1));
      await setImmediate();

      Assert.areEqual("notice Busy,none", prompt.shown.join(","));
      Assert.areEqual("ask,save,stop IfIdle,prompt", host.calls.join(","));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("QuitNow", "null", "ask,save,stop IfIdle,prompt,stop IfIdle,exit")
  @TestData("Cancel", "SaveFailed", "ask,save")
  public async asksAboutWhatCouldNotBeSavedOnceAndSavesNothingAgainWhenThePersonQuitsAnyway(choice: string, answer: string, calls: string): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    host.watched.prompt = prompt;
    host.busy.push(true);
    host.saves.push(new QuitRefusal(QuitAnswer.SaveFailed, [prompt], QuitFlowTests.FAILURES));
    const flow = QuitFlowTests.create(host, null);

    const quit = flow.quitAsync();
    await Condition.waitAsync(() => prompt.shown.length === 1);
    flow.answer(prompt, choice);
    const cause = await quit;

    Assert.areEqual(answer, String(cause));
    Assert.areEqual(calls, host.calls.join(","));
    Assert.areEqual("notice Notes couldn't save,none", prompt.shown.join(","));
  }

  @TestMethod
  public async cancelsTheQuitWhenTheWindowThatSaysWhyItWaitsCloses(): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    host.isLastWindow = false;
    host.watched.prompt = prompt;
    host.stopping = new Promise<void>(() => undefined);
    const flow = QuitFlowTests.create(host, null);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const quit = flow.quitAsync();
      await Condition.waitAsync(() => host.calls.includes("stop IfIdle"));
      mock.timers.tick(2_000);
      const canClose = await flow.canCloseAsync(prompt);

      Assert.areEqual(QuitAnswer.Stayed, await quit);
      Assert.isTrue(canClose);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("saved", "true", "")
  @TestData("refused", "false", "")
  @TestData("failed Cancel", "false", "notice Notes couldn't save,none")
  @TestData("failed QuitNow", "true", "notice Notes couldn't save,none")
  @TestData("busy Cancel", "false", "notice Busy,none")
  @TestData("busy QuitNow", "true", "notice Busy,none")
  public async letsThePersonCloseAWindowThatCannotSaveOrWaits(state: string, expected: string, shown: string): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    host.watched.prompt = prompt;
    const flow = QuitFlowTests.create(host, null);
    const [outcome, choice] = state.split(" ");
    const save = (): Promise<boolean> => outcome === "busy" ? new Promise(() => undefined) : Promise.resolve(outcome === "saved");
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const closing = flow.saveToCloseAsync(prompt, save, () => outcome === "failed" ? QuitFlowTests.FAILURES : []);
      await setImmediate();
      if (outcome === "busy")
        mock.timers.tick(2_000);
      flow.answer(prompt, choice);

      Assert.areEqual(expected, String(await closing));
      Assert.areEqual(shown, prompt.shown.join(","));
      Assert.isFalse(flow.answer(prompt, "Cancel"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("QuitNow", "true")
  @TestData("Cancel", "false")
  @TestData("changes", "true")
  public async asksAgainBeforeItClosesAWindowThatLosesMoreThanThePersonAgreedTo(then: string, expected: string): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    host.watched.prompt = prompt;
    host.watched.losses = ["a 1"];
    const flow = QuitFlowTests.create(host, null);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const closing = flow.saveToCloseAsync(prompt, () => new Promise(() => undefined), () => []);
      mock.timers.tick(2_000);
      host.watched.losses = ["a 2"];
      flow.answer(prompt, "QuitNow", 1);
      await Condition.waitAsync(() => prompt.shown.length === 3);
      const isOldTaken = flow.answer(prompt, "QuitNow", 1);
      if (then === "changes") {
        host.watched.losses = [];
        flow.refresh(prompt);
      }
      else
        flow.answer(prompt, then, 2);

      Assert.areEqual(`false ${expected}`, `${isOldTaken} ${await closing}`);
      Assert.areEqual("none", prompt.shown.at(-1));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async endsTheNoticeOfAClosingWindowWhenTheAppQuitsAndCoversOtherQuestionsMeanwhile(): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    host.watched.prompt = prompt;
    const flow = QuitFlowTests.create(host, null);
    const { signal } = new AbortController();
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const before = await flow.coverAsync(prompt, signal);
      const closing = flow.saveToCloseAsync(prompt, () => new Promise(() => undefined), () => []);
      mock.timers.tick(2_000);
      const covering = flow.coverAsync(prompt, signal);
      await flow.quitAsync();

      Assert.areEqual("false,false,true", [before, await closing, await covering].join(","));
      Assert.areEqual("ask,save,stop IfIdle,exit", host.calls.join(","));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async refusesOnlyTheCloseOfTheWindowThatKeptTheQuitOpenInEitherPhase(): Promise<void> {
    for (const answer of [QuitAnswer.KeptOpen, QuitAnswer.KeptUnsavedText, QuitAnswer.SaveFailed]) {
      for (const phase of ["ask", "save"]) {
        const kept = new FakeQuitPrompt();
        const other = new FakeQuitPrompt();
        const host = new FakeQuitHost();
        host.isLastWindow = false;
        host.asks.push(phase === "ask" ? new QuitRefusal(answer, [kept]) : null);
        host.saves.push(new QuitRefusal(answer, [kept]));
        const flow = QuitFlowTests.create(host, null);

        const quit = flow.quitAsync();
        const closes = [flow.canCloseAsync(kept), flow.canCloseAsync(other)];

        Assert.areEqual(answer, await quit);
        Assert.areEqual("false,true", (await Promise.all(closes)).join(","));
        Assert.isTrue(await flow.canCloseAsync(kept));
      }
    }
  }

  @TestMethod
  public async closesAWindowThatIsNotTheLastOrOneAppKeepsRunningWithoutAndQuitsForTheLastOtherwise(): Promise<void> {
    const host = new FakeQuitHost();
    const flow = QuitFlowTests.create(host, null);
    const prompt = new FakeQuitPrompt();

    host.isLastWindow = false;
    const notLast = await flow.canCloseAsync(prompt);
    host.isLastWindow = true;
    host.keepsRunning = true;
    const kept = await flow.canCloseAsync(prompt);
    host.keepsRunning = false;
    const last = await flow.canCloseAsync(prompt);

    Assert.areEqual("true,true,false", [notLast, kept, last].join(","));
    Assert.areEqual("quit", host.calls.join(","));
  }

  @TestMethod
  public async exitsWithoutAskingOnceTheWindowsHaveSavedWhenTheRuntimeStopsOrIsKept(): Promise<void> {
    const host = new FakeQuitHost();

    const stayed = await QuitFlowTests.create(host, new WorkReport(["Indexing"], 1)).quitAsync();

    Assert.isNull(stayed);
    Assert.areEqual("ask,save,stop IfIdle,exit", host.calls.join(","));
  }

  @TestMethod
  public async staysWithoutStoppingWhenAWindowCannotSave(): Promise<void> {
    const first = new FakeQuitHost();
    first.saves.push(new QuitRefusal(QuitAnswer.SaveFailed, []));
    const second = new FakeQuitHost();
    second.busy.push(true);
    second.saves.push(null, new QuitRefusal(QuitAnswer.SaveFailed, []));

    const causes = [await QuitFlowTests.create(first, null).quitAsync(), await QuitFlowTests.create(second, null).quitAsync()];

    Assert.areEqual("SaveFailed,SaveFailed", causes.join(","));
    Assert.areEqual("ask,save", first.calls.join(","));
    Assert.areEqual("ask,save,stop IfIdle,prompt,save", second.calls.join(","));
  }

  @TestMethod
  public async staysWithoutSavingOrStoppingWhenADocumentIsKeptOpen(): Promise<void> {
    const host = new FakeQuitHost();
    host.asks.push(new QuitRefusal(QuitAnswer.KeptOpen, []));

    const cause = await QuitFlowTests.create(host, null).quitAsync();

    Assert.areEqual(QuitAnswer.KeptOpen, cause);
    Assert.areEqual("ask", host.calls.join(","));
  }

  @TestMethod
  public async asksWhileWorkRunsAndSavesAgainBeforeStoppingTheWorkOrStaysWhenCancelled(): Promise<void> {
    const prompt = new FakeQuitPrompt();
    const stopping = new FakeQuitHost();
    stopping.busy.push(true);
    stopping.prompt = prompt;
    const cancelling = new FakeQuitHost();
    cancelling.busy.push(true);
    cancelling.prompt = prompt;
    const asker = new QuitCoordinator(() => Promise.resolve(new WorkReport(["Indexing"], 1)));

    const stopped = new QuitFlow(stopping, asker).quitAsync();
    await Condition.waitAsync(() => prompt.shown.length === 1);
    asker.answer(prompt, QuitChoice.Stop);
    await stopped;
    const cancelled = new QuitFlow(cancelling, asker).quitAsync();
    await Condition.waitAsync(() => prompt.shown.length === 3);
    asker.answer(prompt, QuitChoice.Cancel);
    const cause = await cancelled;

    Assert.areEqual("ask,save,stop IfIdle,prompt,save,stop StopWork,exit", stopping.calls.join(","));
    Assert.areEqual("ask,save,stop IfIdle,prompt", cancelling.calls.join(","));
    Assert.areEqual(QuitAnswer.Stayed, cause);
  }

  @TestMethod
  public async asksTheRuntimeToStopOnlyIfIdleAgainOnceTheWorkIsGoneOrNoWindowCanAsk(): Promise<void> {
    const ended = new FakeQuitHost();
    ended.busy.push(true, true);
    ended.prompt = new FakeQuitPrompt();
    const unasked = new FakeQuitHost();
    unasked.busy.push(true);
    unasked.prompt = null;

    await QuitFlowTests.create(ended, new WorkReport([], 2)).quitAsync();
    await QuitFlowTests.create(unasked, new WorkReport(["Indexing"], 1)).quitAsync();

    Assert.areEqual("ask,save,stop IfIdle,prompt,save,stop IfIdle,exit", ended.calls.join(","));
    Assert.areEqual("ask,save,stop IfIdle,prompt,save,stop IfIdle,exit", unasked.calls.join(","));
  }

  @TestMethod
  public async runsOneQuitAtATimeAndLetsAWindowClosingMeanwhileEndItsQuestion(): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    const saving = Promise.withResolvers<void>();
    host.saving = saving.promise;
    host.busy.push(true);
    host.isLastWindow = false;
    host.prompt = prompt;
    const flow = QuitFlowTests.create(host, new WorkReport(["Indexing"], 1));
    const quittingBefore = flow.isQuitting;

    const first = flow.quitAsync();
    const second = flow.quitAsync();
    const isSame = first === second;
    const quittingMeanwhile = flow.isQuitting;
    saving.resolve();
    await Condition.waitAsync(() => prompt.shown.length === 1);
    const closing = flow.canCloseAsync(prompt);
    await first;
    const canClose = await closing;
    const quittingAfter = flow.isQuitting;
    await flow.quitAsync();

    Assert.isTrue(isSame);
    Assert.areEqual("false,true,false", [quittingBefore, quittingMeanwhile, quittingAfter].join(","));
    Assert.isTrue(canClose);
    Assert.areEqual("Indexing,none", prompt.shown.join(","));
    Assert.areEqual("ask,save,stop IfIdle,prompt,ask,save,stop IfIdle,exit", host.calls.join(","));
  }

  @TestMethod
  public async keepsAWindowOpenOnceAppIsExiting(): Promise<void> {
    const host = new FakeQuitHost();
    host.hasExited = true;

    Assert.isFalse(await QuitFlowTests.create(host, null).canCloseAsync(new FakeQuitPrompt()));
    Assert.areEqual(0, host.calls.length);
  }

  @TestMethod
  @TestData("answers", "clears", "null", "ask,save,stop IfIdle,stop IfIdle,exit", "notice Busy,notice Busy,none")
  @TestData("answers", "Cancel", "Stayed", "ask,save,stop IfIdle", "notice Busy,none")
  @TestData("answers", "QuitNow", "null", "ask,save,stop IfIdle,exit now", "notice Busy,none")
  @TestData("is gone", "clears", "null", "ask,save,stop IfIdle,stop IfIdle,exit", "notice Busy,notice Busy,none")
  @TestData("is gone", "Cancel", "Stayed", "ask,save,stop IfIdle", "notice Busy,none")
  @TestData("saves", "clears", "null", "ask,save,stop IfIdle,exit", "notice Busy,notice Busy,none")
  @TestData("saves", "Cancel", "Stayed", "ask,save", "notice Busy,none")
  public async waitsForThePersonWhileItsNoticeSaysThatTextIsLostAlsoOnceTheRuntime(end: string, then: string, answer: string, calls: string, shown: string): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    const late = Promise.withResolvers<void>();
    host.watched.prompt = prompt;
    host.watched.losesText = true;
    host.stopsAnyway = end === "is gone";
    host[end === "saves" ? "saving" : "stopping"] = late.promise;
    const flow = QuitFlowTests.create(host, null);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const quit = flow.quitAsync();
      await Condition.waitAsync(() => host.calls.at(-1) === (end === "saves" ? "save" : "stop IfIdle"));
      mock.timers.tick(2_000);
      late.resolve();
      await setImmediate();
      const waiting = `${flow.isQuitting} ${prompt.shown.join(",")} ${host.hasExited}`;
      if (then === "clears") {
        host.watched.losesText = false;
        flow.refresh(prompt);
      }
      else
        flow.answer(prompt, then);

      Assert.areEqual("true notice Busy false", waiting);
      Assert.areEqual(answer, String(await quit));
      Assert.areEqual(calls, host.calls.join(","));
      Assert.areEqual(shown, prompt.shown.join(","));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("a quit")
  @TestData("a shutdown")
  public async getsThroughByItselfWithOneRequestWhenTheRuntimeAlwaysAnswersThreeSecondsLateIn(kind: string): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    host.watched.prompt = prompt;
    const flow = QuitFlowTests.create(host, null);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      let late = Promise.withResolvers<void>();
      host.stopping = late.promise;
      if (kind === "a shutdown")
        flow.hurry();
      const quit = flow.quitAsync();
      await Condition.waitAsync(() => host.calls.at(-1) === "stop IfIdle");
      for (let round = 0; round < 5 && !host.hasExited; round++) {
        mock.timers.tick(3_000);
        const answered = late;
        late = Promise.withResolvers<void>();
        host.stopping = late.promise;
        answered.resolve();
        await setImmediate();
      }

      Assert.areEqual("ask,save,stop IfIdle,exit", host.calls.join(","));
      Assert.areEqual("notice Busy,none", prompt.shown.join(","));
      Assert.isNull(await quit);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async quitsNowByItselfFiveSecondsAfterItsNoticeInAShutdownAlsoWhenItAsksTheRuntimeToStopMeanwhile(): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    const saving = Promise.withResolvers<void>();
    const stopping = Promise.withResolvers<void>();
    host.watched.prompt = prompt;
    host.saving = saving.promise;
    host.stopping = stopping.promise;
    const flow = QuitFlowTests.create(host, null);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      flow.hurry();
      const quit = flow.quitAsync();
      await Condition.waitAsync(() => host.calls.at(-1) === "save");
      mock.timers.tick(2_000);
      mock.timers.tick(4_000);
      saving.resolve();
      await Condition.waitAsync(() => host.calls.at(-1) === "stop IfIdle");
      mock.timers.tick(999);
      await setImmediate();
      const early = host.hasExited;
      mock.timers.tick(1);
      await setImmediate();

      Assert.isFalse(early);
      Assert.areEqual("ask,save,stop IfIdle,exit now", host.calls.join(","));
      Assert.areEqual("notice Busy,none", prompt.shown.join(","));
      Assert.isNull(await quit);
      stopping.resolve();
      await setImmediate();
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async asksAboutWorkOnlyOnceNothingIsLostAnyMore(): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    const work = Promise.withResolvers<WorkReport | null>();
    let isRead = false;
    const asker = new QuitCoordinator(() => {
      isRead = true;
      return work.promise;
    });
    const flow = new QuitFlow(host, asker);
    host.watched.prompt = prompt;
    host.watched.losesText = true;
    host.prompt = prompt;
    host.busy.push(true);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const quit = flow.quitAsync();
      await Condition.waitAsync(() => isRead);
      mock.timers.tick(2_000);
      work.resolve(new WorkReport(["Indexing"], 1));
      await setImmediate();
      const whileLosing = prompt.shown.join(",");
      host.watched.losesText = false;
      flow.refresh(prompt);
      await Condition.waitAsync(() => prompt.shown.includes("Indexing"));
      asker.answer(prompt, QuitChoice.Cancel);

      Assert.areEqual("notice Busy", whileLosing);
      Assert.areEqual(QuitAnswer.Stayed, await quit);
      Assert.areEqual("notice Busy,notice Busy,none,Indexing,none", prompt.shown.join(","));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("clears", "true")
  @TestData("QuitNow", "true")
  @TestData("Cancel", "false")
  public async keepsAClosingWindowOpenWhileItsNoticeSaysThatTextIsLostAlsoOnceItSaved(then: string, expected: string): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    const saving = Promise.withResolvers<boolean>();
    host.watched.prompt = prompt;
    host.watched.losesText = true;
    const flow = QuitFlowTests.create(host, null);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      let isClosed = false;
      const closing = flow.saveToCloseAsync(prompt, () => saving.promise, () => []).finally(() => {
        isClosed = true;
      });
      mock.timers.tick(2_000);
      saving.resolve(true);
      await setImmediate();
      const wasClosed = isClosed;
      if (then === "clears") {
        host.watched.losesText = false;
        flow.refresh(prompt);
      }
      else
        flow.answer(prompt, then);

      Assert.isFalse(wasClosed);
      Assert.areEqual(expected, String(await closing));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("failed save", "false", 0)
  @TestData("cancelled", "false", 0)
  @TestData("own document", "false", 0)
  @TestData("another window", "true", 1)
  public async givesACloseThatStartsToSaveDuringAQuitWayToItAndGoesOnOnlyWhenAnotherWindowStoppedIt(stop: string, expected: string, saves: number): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    host.watched.prompt = prompt;
    if (stop === "failed save")
      host.saves.push(new QuitRefusal(QuitAnswer.SaveFailed, [prompt], QuitFlowTests.FAILURES));
    else if (stop === "cancelled")
      host.saving = new Promise<void>(() => undefined);
    else
      host.asks.push(new QuitRefusal(QuitAnswer.KeptOpen, [stop === "own document" ? prompt : new FakeQuitPrompt()]));
    const flow = QuitFlowTests.create(host, null);
    let saved = 0;
    const save = (): Promise<boolean> => {
      saved++;
      return Promise.resolve(true);
    };
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const quit = flow.quitAsync();
      const closing = flow.saveToCloseAsync(prompt, save, () => []);
      if (stop === "failed save" || stop === "cancelled") {
        await Condition.waitAsync(() => host.calls.includes("save"));
        mock.timers.tick(2_000);
        await Condition.waitAsync(() => prompt.shown.length === 1);
        flow.answer(prompt, QuitChoice.Cancel);
      }
      await quit;

      Assert.areEqual(expected, String(await closing));
      Assert.areEqual(saves, saved);
      Assert.isTrue(await flow.saveToCloseAsync(prompt, save, () => []));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async keepsTheLastWindowOpenWhenItsCloseCancelsTheQuitItsNoticeTellsAbout(): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    host.watched.prompt = prompt;
    host.stopping = new Promise<void>(() => undefined);
    const flow = QuitFlowTests.create(host, null);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const quit = flow.quitAsync();
      await Condition.waitAsync(() => host.calls.includes("stop IfIdle"));
      mock.timers.tick(2_000);
      const canClose = await flow.canCloseAsync(prompt);

      Assert.isFalse(canClose);
      Assert.areEqual(QuitAnswer.Stayed, await quit);
      Assert.areEqual("ask,save,stop IfIdle", host.calls.join(","));
      Assert.isFalse(await flow.canCloseAsync(prompt));
      Assert.areEqual("quit", host.calls.at(-1));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("asks", false)
  @TestData("waits", false)
  @TestData("asks", true)
  public async keepsTheLastWindowOpenWhenItsCloseCancelsTheQuitThatAsksAboutWorkUnlessTheAppStaysWithoutWindows(state: string, keepsRunning: boolean): Promise<void> {
    const host = new FakeQuitHost();
    const prompt = new FakeQuitPrompt();
    host.busy.push(true);
    host.prompt = prompt;
    host.keepsRunning = keepsRunning;
    const asker = new QuitCoordinator(() => Promise.resolve(new WorkReport(["Indexing"], 1)));
    const flow = new QuitFlow(host, asker);

    const quit = flow.quitAsync();
    await Condition.waitAsync(() => prompt.shown.length === 1);
    if (state === "waits")
      asker.answer(prompt, QuitChoice.Wait);
    const canClose = await flow.canCloseAsync(prompt);

    Assert.areEqual(keepsRunning, canClose);
    Assert.areEqual(QuitAnswer.Stayed, await quit);
    Assert.areEqual("prompt", host.calls.at(-1));
    Assert.areEqual("none", prompt.shown.at(-1));
    Assert.areEqual(keepsRunning, await flow.canCloseAsync(prompt));
    Assert.areEqual(keepsRunning ? "prompt" : "quit", host.calls.at(-1));
  }

  private static create(host: FakeQuitHost, work: WorkReport | null): QuitFlow {
    return new QuitFlow(host, new QuitCoordinator(() => Promise.resolve(work)));
  }
}
