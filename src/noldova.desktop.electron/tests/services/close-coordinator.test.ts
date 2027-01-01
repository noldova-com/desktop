/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentOutOfRangeException } from "@noldova/context.exceptions";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { CloseCoordinator, CloseRequestKind, KeptModuleText } from "@noldova/desktop.electron";
import { KeptText } from "@noldova/desktop.protocol";

@TestClass
export class CloseCoordinatorTests {
  @TestMethod
  public async sharesConsentAcrossOverlappingRequestsAndQuitSavesButNotAnotherCloseOrDraft(): Promise<void> {
    const ids: string[] = [];
    const coordinator = new CloseCoordinator(t => ids.push(t) > 0, 1);
    let asked = 0;
    coordinator.onUnsavedTextTimeout(() => Promise.resolve(++asked === 1));
    Assert.isFalse(coordinator.setUnsavedText("true"));
    coordinator.setUnsavedText(true);

    const close = coordinator.requestAsync();
    const quit = coordinator.requestAsync(CloseRequestKind.Ask);

    Assert.isTrue(await close);
    Assert.isTrue(await quit);
    Assert.isFalse(coordinator.answer(ids[0], false));
    Assert.isTrue(await coordinator.requestAsync(CloseRequestKind.Save));
    Assert.isTrue(await coordinator.requestAsync(CloseRequestKind.Save));
    Assert.areEqual(1, asked);
    coordinator.setUnsavedText(false);
    coordinator.setUnsavedText(true);
    Assert.isFalse(await coordinator.requestAsync(CloseRequestKind.Save));
    Assert.isFalse(await coordinator.requestAsync());
    Assert.areEqual(3, asked);
    coordinator.release();
    Assert.isTrue(await coordinator.requestAsync());
    Assert.areEqual(3, asked);
  }

  @TestMethod
  public async asksAgainForADraftStartedAfterTheConsentWhileTheFirstOneIsStillReported(): Promise<void> {
    const coordinator = new CloseCoordinator(() => true, 1);
    let asked = 0;
    coordinator.onUnsavedTextTimeout(() => Promise.resolve(++asked === 1));
    coordinator.setUnsavedText(true);

    const consent = await coordinator.requestAsync(CloseRequestKind.Ask);
    coordinator.setUnsavedText(true);
    const save = await coordinator.requestAsync(CloseRequestKind.Save);

    Assert.isTrue(consent);
    Assert.isFalse(save);
    Assert.areEqual(2, asked);
  }

  @TestMethod
  public async tellsATimeoutThatKeptTheWindowFromTheWindowsOwnAnswer(): Promise<void> {
    const ids: string[] = [];
    const coordinator = new CloseCoordinator(t => ids.push(t) > 0, 1);
    coordinator.setUnsavedText(true);
    const before = coordinator.isKeptByTimeout;

    await coordinator.requestAsync(CloseRequestKind.Ask);
    const afterTimeout = coordinator.isKeptByTimeout;
    const answered = coordinator.requestAsync(CloseRequestKind.Ask);
    coordinator.answer(ids[1], false);
    await answered;
    const afterAnswer = coordinator.isKeptByTimeout;
    coordinator.onUnsavedTextTimeout(() => Promise.resolve(true));
    await coordinator.requestAsync(CloseRequestKind.Ask);

    Assert.areEqual("false,true,false,false", [before, afterTimeout, afterAnswer, coordinator.isKeptByTimeout].join(","));
  }

  @TestMethod
  public async goesOnWithTheCloseWhenThePageClearsItsTextWhileTheQuestionIsOpenButNotForANewDraft(): Promise<void> {
    const answers: boolean[] = [];
    for (const reports of [[false], [true], [false, true]]) {
      const coordinator = new CloseCoordinator(() => true, 1);
      const asked = Promise.withResolvers<void>();
      coordinator.onUnsavedTextTimeout(signal => new Promise((resolve, reject) => {
        signal.addEventListener("abort", () => reports.length === 1 ? resolve(false) : reject(new Error("The question was taken away.")));
        asked.resolve();
      }));
      coordinator.setUnsavedText(true);

      const closing = coordinator.requestAsync();
      await asked.promise;
      for (const report of reports)
        coordinator.setUnsavedText(report);
      answers.push(await closing, coordinator.isKeptByTimeout);
    }

    Assert.areEqual("true,false,false,true,false,true", answers.join(","));
  }

  @TestMethod
  public async keepsTextWhenTheQuestionIsMissingFailsOrBelongsToAReplacedPage(): Promise<void> {
    const coordinator = new CloseCoordinator(() => true, 1);
    coordinator.setUnsavedText(true);
    Assert.isFalse(await coordinator.requestAsync());
    coordinator.onUnsavedTextTimeout(() => Promise.reject(new Error("Cannot show dialog")));
    Assert.isFalse(await coordinator.requestAsync());
    const asked = Promise.withResolvers<void>();
    const reply = Promise.withResolvers<boolean>();
    coordinator.onUnsavedTextTimeout(() => {
      asked.resolve();
      return reply.promise;
    });

    const closing = coordinator.requestAsync();
    await asked.promise;
    coordinator.release();
    coordinator.setUnsavedText(true);
    reply.resolve(true);

    Assert.isFalse(await closing);
  }

  @TestMethod
  @TestData(0)
  @TestData(1.5)
  public needsAPositiveWholeTimeout(timeout: number): void {
    Assert.throws(() => new CloseCoordinator(() => true, timeout), ArgumentOutOfRangeException);
  }

  @TestMethod
  public async closesWhenTheWindowAnswersSaved(): Promise<void> {
    const requestIds: string[] = [];
    const coordinator = new CloseCoordinator(t => requestIds.push(t) > 0, 60000);

    const canClose = coordinator.requestAsync();

    Assert.areEqual(1, requestIds.length);
    Assert.isTrue(coordinator.answer(requestIds[0], true));
    Assert.isTrue(await canClose);
    Assert.isFalse(coordinator.answer(requestIds[0], true));
  }

  @TestMethod
  public async staysOpenWhenTheWindowKeepsWork(): Promise<void> {
    const requestIds: string[] = [];
    const coordinator = new CloseCoordinator(t => requestIds.push(t) > 0, 60000);

    const canClose = coordinator.requestAsync();
    coordinator.answer(requestIds[0], false);

    Assert.isFalse(await canClose);
  }

  @TestMethod
  public async givesEachRequestItsOwnId(): Promise<void> {
    const requestIds: string[] = [];
    const coordinator = new CloseCoordinator(t => requestIds.push(t) > 0, 60000);

    const first = coordinator.requestAsync();
    const second = coordinator.requestAsync();
    coordinator.answer(requestIds[1], false);
    coordinator.answer(requestIds[0], true);

    Assert.areNotEqual(requestIds[0], requestIds[1]);
    Assert.isTrue(await first);
    Assert.isFalse(await second);
  }

  @TestMethod
  public async ignoresAnswersThatDoNotMatchARequest(): Promise<void> {
    const requestIds: string[] = [];
    const coordinator = new CloseCoordinator(t => requestIds.push(t) > 0, 60000);

    const canClose = coordinator.requestAsync();

    Assert.isFalse(coordinator.answer("another", true));
    Assert.isFalse(coordinator.answer(42, true));
    Assert.isFalse(coordinator.answer(requestIds[0], "yes"));
    Assert.isTrue(coordinator.answer(requestIds[0], false));
    Assert.isFalse(await canClose);
  }

  @TestMethod
  public async closesWhenTheRequestCannotBeSent(): Promise<void> {
    const coordinator = new CloseCoordinator(() => false, 60000);

    Assert.isTrue(await coordinator.requestAsync());
  }

  @TestMethod
  public async closesWhenTheWindowDoesNotAnswerInTime(): Promise<void> {
    const requestIds: string[] = [];
    const coordinator = new CloseCoordinator(t => requestIds.push(t) > 0, 1);

    Assert.isTrue(await coordinator.requestAsync());
    Assert.isFalse(coordinator.answer(requestIds[0], false));
  }

  @TestMethod
  public async tellsTheWindowWhatTheRequestAsks(): Promise<void> {
    const kinds: CloseRequestKind[] = [];
    const coordinator = new CloseCoordinator((_t, u) => kinds.push(u) > 0, 60000);

    const closing = coordinator.requestAsync();
    const asking = coordinator.requestAsync(CloseRequestKind.Ask);
    const saving = coordinator.requestAsync(CloseRequestKind.Save);
    coordinator.release();
    await Promise.all([closing, asking, saving]);

    Assert.areEqual("Close,Ask,Save", kinds.join(","));
  }

  @TestMethod
  public async waitsPastTheTimeoutForAHeldRequest(): Promise<void> {
    const requestIds: string[] = [];
    const coordinator = new CloseCoordinator(t => requestIds.push(t) > 0, 1);

    const canClose = coordinator.requestAsync();
    const isHeld = coordinator.hold(requestIds[0]);
    const timedOut = coordinator.requestAsync();
    await timedOut;

    Assert.isTrue(isHeld);
    Assert.isTrue(coordinator.answer(requestIds[0], false));
    Assert.isFalse(await canClose);
  }

  @TestMethod
  public async keepsWhatThePageCouldNotSaveUntilTheNextRequest(): Promise<void> {
    const ids: string[] = [];
    const coordinator = new CloseCoordinator(t => ids.push(t) > 0, 60000);
    const before = coordinator.failures.length;

    const failing = coordinator.requestAsync(CloseRequestKind.Save);
    coordinator.answer(ids[0], false, [{ title: "Notes couldn't save", text: "The disk is full.", isKept: false }]);
    await failing;
    const failures = coordinator.failures.map(t => `${t.title}: ${t.text}`).join(",");
    const saving = coordinator.requestAsync(CloseRequestKind.Save);
    const during = coordinator.failures.length;
    coordinator.answer(ids[1], true);
    await saving;

    Assert.areEqual("0,Notes couldn't save: The disk is full.,0,0", [before, failures, during, coordinator.failures.length].join(","));
  }

  @TestMethod
  public async asksNothingAboutTextThatIsAllKeptUntilTheNextCloseOrAnotherText(): Promise<void> {
    const coordinator = new CloseCoordinator(() => true, 1);
    const plan = new KeptModuleText("notes", new KeptText("plan", "Your plan", "Ship it."), "main");
    let asked = 0;
    coordinator.onUnsavedTextTimeout(() => Promise.resolve(++asked === 0));
    coordinator.startKeeping()([plan], true);
    const states = [`${coordinator.losesText} ${coordinator.kept.length}`];
    coordinator.setUnsavedText(true);
    coordinator.startKeeping()([plan], false);
    states.push(`${coordinator.losesText} ${coordinator.kept.length}`);
    coordinator.startKeeping()([plan], true);
    coordinator.forgetKept("notes", "list");
    states.push(`${coordinator.losesText} ${coordinator.kept.length}`);

    const canClose = await coordinator.requestAsync(CloseRequestKind.Save);
    const askedForKept = asked;
    coordinator.forgetKept("notes", "plan");
    states.push(`${coordinator.losesText} ${coordinator.kept.length}`);
    const canCloseLater = await coordinator.requestAsync(CloseRequestKind.Ask);
    states.push(`${coordinator.losesText} ${coordinator.kept.length}`);

    Assert.areEqual("false 0,true 1,false 1,false 0,true 0", states.join(","));
    Assert.areEqual("true 0 false 1", `${canClose} ${askedForKept} ${canCloseLater} ${asked}`);
  }

  @TestMethod
  public async leavesTheCloseToThePersonWhileADocumentOrTheMainProcessAsksThemOrTheyAgreedToLoseText(): Promise<void> {
    const ids: string[] = [];
    const coordinator = new CloseCoordinator(t => ids.push(t) > 0, 1);
    const asked = Promise.withResolvers<void>();
    const reply = Promise.withResolvers<boolean>();
    coordinator.onUnsavedTextTimeout(() => {
      asked.resolve();
      return reply.promise;
    });
    const states = [coordinator.isLeftToPerson];

    const held = coordinator.requestAsync(CloseRequestKind.Ask);
    states.push(coordinator.isLeftToPerson);
    coordinator.hold(ids[0]);
    states.push(coordinator.isLeftToPerson);
    coordinator.answer(ids[0], true);
    await held;
    coordinator.setUnsavedText(true);
    const consent = coordinator.requestAsync(CloseRequestKind.Ask);
    await asked.promise;
    states.push(coordinator.isLeftToPerson);
    reply.resolve(true);
    await consent;
    states.push(coordinator.isLeftToPerson);
    const saving = coordinator.requestAsync(CloseRequestKind.Save);
    states.push(coordinator.isLeftToPerson);
    await saving;
    coordinator.setUnsavedText(true);
    const later = coordinator.requestAsync(CloseRequestKind.Save);
    states.push(coordinator.isLeftToPerson);
    await later;

    Assert.areEqual("false,false,true,true,false,true,false", states.join(","));
  }

  @TestMethod
  public async knowsTextReportedSinceItsNewestSaveUntilThatIsClearedKeptOrGivenUp(): Promise<void> {
    const coordinator = new CloseCoordinator(() => true, 1);
    const states: string[] = [];
    const note = (): number => states.push(`${coordinator.hasTextSinceSave} ${coordinator.losesTextSinceSave}`);
    coordinator.onUnsavedTextTimeout(() => Promise.resolve(true));
    coordinator.setUnsavedText(true);
    note();
    await coordinator.requestAsync(CloseRequestKind.Save);
    note();
    coordinator.setUnsavedText(true);
    note();
    coordinator.startKeeping()([], true);
    note();
    const kept = await coordinator.requestAsync(CloseRequestKind.Keep);
    note();
    coordinator.setUnsavedText(true);
    const givenUp = await coordinator.requestAsync(CloseRequestKind.Keep);
    note();
    coordinator.setUnsavedText(false);
    note();

    Assert.areEqual("true true,false false,true true,true false,false false,false false,false false", states.join(","));
    Assert.isTrue(kept && givenUp);
  }

  @TestMethod
  public async losesTextReportedAfterTheFirstSaveAlsoOnceALaterSaveLeftItUntilThePersonAgrees(): Promise<void> {
    const coordinator = new CloseCoordinator(() => false, 1);
    const states: string[] = [];
    const note = (): number => states.push(`${coordinator.hasTextSinceSave} ${coordinator.losesTextSinceSave}`);
    coordinator.setUnsavedText(true);
    await coordinator.requestAsync(CloseRequestKind.Save);
    note();
    coordinator.setUnsavedText(true);
    await coordinator.requestAsync(CloseRequestKind.Save);
    note();
    coordinator.acceptLoss();
    note();
    coordinator.setUnsavedText(true);
    note();
    await coordinator.requestAsync(CloseRequestKind.Ask);
    await coordinator.requestAsync(CloseRequestKind.Save);
    note();

    Assert.areEqual("false false,false true,false false,true true,false false", states.join(","));
  }

  @TestMethod
  public async countsAnOlderCopyAsNoLongerCompleteWhileANewerOneIsWrittenOrOnceThatFailed(): Promise<void> {
    const coordinator = new CloseCoordinator(() => false, 1);
    const states: string[] = [];
    const note = (): number => states.push(`${coordinator.losesText} ${coordinator.losesTextSinceSave}`);
    coordinator.setUnsavedText(true);
    await coordinator.requestAsync(CloseRequestKind.Save);
    coordinator.startKeeping()([], true);
    note();
    const older = coordinator.startKeeping();
    const newer = coordinator.startKeeping();
    note();
    older([], true);
    note();
    newer([], false, true);
    note();
    coordinator.startKeeping()([], true);
    note();

    Assert.areEqual("false false,true false,true false,true true,false false", states.join(","));
  }

  @TestMethod
  public async countsNoCopyUntilThePageConfirmedTheLastRequestToKeepItsTexts(): Promise<void> {
    const ids: string[] = [];
    const coordinator = new CloseCoordinator(t => ids.push(t) > 0, 1);
    const gone = new CloseCoordinator(() => false, 1);
    const plan = new KeptModuleText("notes", new KeptText("plan", "Your plan", "Ship it."), "main");
    const states: string[] = [];
    const note = (): number => states.push(`${coordinator.losesText} ${coordinator.losesTextSinceSave} ${coordinator.kept.length}`);
    let asked = 0;
    let told = 0;
    coordinator.onUnsavedTextTimeout(() => Promise.resolve(++asked === 0));
    coordinator.setUnsavedText(true);
    gone.setUnsavedText(true);
    coordinator.onTextReported(() => told++);
    await coordinator.requestAsync(CloseRequestKind.Save);
    coordinator.startKeeping()([plan], true);
    gone.startKeeping()([plan], true);
    note();
    const canClose = await coordinator.requestAsync(CloseRequestKind.Keep);
    note();
    const keeping = coordinator.requestAsync(CloseRequestKind.Keep);
    const isLate = coordinator.answer(ids[1], true);
    note();
    coordinator.answer(ids[2], true);
    note();

    Assert.areEqual("false false 1,true true 0,true true 0,false false 1", states.join(","));
    Assert.areEqual("false 1 false true 1", `${canClose} ${asked} ${isLate} ${await keeping} ${told}`);
    Assert.areEqual("true false", `${await gone.requestAsync(CloseRequestKind.Keep)} ${gone.losesText}`);
  }

  @TestMethod
  public async holdsOnlyAPendingRequest(): Promise<void> {
    const requestIds: string[] = [];
    const coordinator = new CloseCoordinator(t => requestIds.push(t) > 0, 60000);

    const canClose = coordinator.requestAsync();
    const held = [coordinator.hold("another"), coordinator.hold(42), coordinator.hold(requestIds[0]), coordinator.hold(requestIds[0])];
    coordinator.answer(requestIds[0], true);
    await canClose;

    Assert.areEqual("false,false,true,false", held.join(","));
    Assert.isFalse(coordinator.hold(requestIds[0]));
  }

  @TestMethod
  public async closesEveryPendingRequestOnReleaseHeldOnesToo(): Promise<void> {
    const requestIds: string[] = [];
    const coordinator = new CloseCoordinator(t => requestIds.push(t) > 0, 60000);

    const first = coordinator.requestAsync();
    const second = coordinator.requestAsync();
    coordinator.hold(requestIds[1]);
    coordinator.release();

    Assert.isTrue(await first);
    Assert.isTrue(await second);
  }

  @TestMethod
  public tellsEachReportAboutUnsavedTextOnceItCounts(): void {
    const coordinator = new CloseCoordinator(() => true, 1);
    const reported: boolean[] = [];
    coordinator.setUnsavedText(true);
    coordinator.onTextReported(() => reported.push(coordinator.hasUnsavedText));

    coordinator.setUnsavedText(false);
    coordinator.setUnsavedText(true);
    coordinator.setUnsavedText("true");
    coordinator.release();

    Assert.areEqual("false,true,false", reported.join(","));
  }
}
