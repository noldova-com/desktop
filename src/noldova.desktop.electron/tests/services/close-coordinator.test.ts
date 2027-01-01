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
    const last = coordinator.askLastTextAsync();
    states.push(coordinator.isLeftToPerson);
    await last;
    states.push(coordinator.isLeftToPerson);
    coordinator.setUnsavedText(true);
    const later = coordinator.requestAsync(CloseRequestKind.Save);
    states.push(coordinator.isLeftToPerson);
    await later;
    const lastOfNew = coordinator.askLastTextAsync();
    coordinator.setUnsavedText(true);
    states.push(coordinator.isLeftToPerson);
    await lastOfNew;

    Assert.areEqual("false,false,true,true,false,true,true,false,false,false", states.join(","));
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

  @TestMethod
  public async countsOnlyTheAnswerToTheLastQuestionWhateverThePageReportedOrKeptBefore(): Promise<void> {
    const sent: string[] = [];
    const coordinator = new CloseCoordinator((t, u) => sent.push(`${u} ${t}`) > 0, 50);
    const plan = new KeptModuleText("notes", new KeptText("plan", "Your plan", "Ship it."), "main");
    const states: string[] = [];
    const note = (): number => states.push(`${coordinator.losesText} ${coordinator.unacceptedLosses.join("+")} ${coordinator.isLastTextDue} ${coordinator.kept.length}`);
    const idOf = (index: number): string => sent[index]?.split(" ")[1] ?? String.empty;
    let told = 0;
    coordinator.setUnsavedText(true);
    const settle = coordinator.startKeeping();
    coordinator.startKeeping()([plan], true);
    coordinator.onTextReported(() => told++);
    note();
    const first = coordinator.askLastTextAsync(60_000);
    settle([plan], true);
    note();
    const second = coordinator.askLastTextAsync(60_000);
    const isOldTaken = coordinator.answer(idOf(0), true);
    note();
    coordinator.startKeeping()([plan], true);
    const isTaken = coordinator.answer(idOf(1), true);
    await Promise.all([first, second]);
    note();
    coordinator.setUnsavedText(true);
    note();
    await coordinator.askLastTextAsync(1);
    note();
    const isLateTaken = coordinator.answer(idOf(2), true);
    note();
    coordinator.endAttempt();
    coordinator.setUnsavedText(false);
    note();

    Assert.areEqual("false  true 1,true page 1 false 0,true page 1 false 0,false  false 1,true page 2 true 0,true page 2 false 0,true page 2 true 0,false  true 0", states.join(","));
    Assert.areEqual("false true true 4", `${isOldTaken} ${isTaken} ${isLateTaken} ${told}`);
    Assert.isTrue(sent.every(t => t.startsWith("Keep ")));
  }

  @TestMethod
  @TestData(false, false, "false")
  @TestData(false, true, "true")
  @TestData(true, false, "false")
  @TestData(true, true, "true")
  public async losesTheTextOfAPageThatDoesNotAnswerOnlyWhenItReportedSome(isSent: boolean, hasText: boolean, losesText: string): Promise<void> {
    const coordinator = new CloseCoordinator(() => isSent, 5);
    coordinator.setUnsavedText(hasText);

    await coordinator.askLastTextAsync();

    Assert.areEqual(losesText, String(coordinator.losesText));
  }

  @TestMethod
  public async agreesToTheNamedDraftsOnlyAndAsksAgainForOneMoreOrAnEdit(): Promise<void> {
    const coordinator = new CloseCoordinator(() => true, 1);
    const asked: string[] = [];
    const states: string[] = [];
    coordinator.onUnsavedTextTimeout(() => {
      asked.push(coordinator.unacceptedLosses.join("+"));
      if (asked.length === 1)
        coordinator.startKeeping(["1 1", "2 0"])([], false);
      return Promise.resolve(true);
    });
    coordinator.setUnsavedText(true, ["1 0", "2 0"]);

    states.push(String(await coordinator.requestAsync(CloseRequestKind.Ask)), String(await coordinator.requestAsync(CloseRequestKind.Save)));
    coordinator.startKeeping(["1 2", "2 0"]);
    states.push(coordinator.unacceptedLosses.join("+"), String(await coordinator.requestAsync(CloseRequestKind.Save)));
    coordinator.endAttempt();
    states.push(coordinator.unacceptedLosses.join("+"));

    Assert.areEqual("1 0+2 0|1 1|1 2", asked.join("|"));
    Assert.areEqual("true|true|1 2|true|1 2+2 0", states.join("|"));
  }

  @TestMethod
  public async knowsEachKeptDraftAndNoCopyOfAnEndedAttempt(): Promise<void> {
    const coordinator = new CloseCoordinator(() => true, 60_000);
    const plan = new KeptModuleText("notes", new KeptText("plan", "Your plan", "Ship it."), "main");
    const states: string[] = [];
    const note = (): number => states.push(`${coordinator.unacceptedLosses.join("+")} ${coordinator.kept.length}`);
    coordinator.setUnsavedText(true, ["1 0", "2 0"]);
    coordinator.startKeeping(["1 1", "2 0"])([plan], false);
    note();
    coordinator.startKeeping(["1 2", "2 0"]);
    note();
    coordinator.startKeeping(["1 2"])([plan, plan], true);
    note();
    const settle = coordinator.startKeeping(["1 2"]);
    const asking = coordinator.askLastTextAsync();
    coordinator.endAttempt();
    await asking;
    settle([plan], true);
    note();
    coordinator.setUnsavedText(true, []);
    note();

    Assert.areEqual("2 0 1,1 2+2 0 0, 1,1 2 0,page 2 0", states.join(","));
    Assert.areEqual("false,false", [coordinator.setUnsavedText(true, "1 0"), coordinator.setUnsavedText(true, [1])].join(","));
  }

  @TestMethod
  public async losesEveryDraftWhenThePageRefusesThoughItSaidAllAreKept(): Promise<void> {
    const ids: string[] = [];
    const coordinator = new CloseCoordinator(t => ids.push(t) > 0, 60_000);
    const plan = new KeptModuleText("notes", new KeptText("plan", "Your plan", "Ship it."), "main");
    coordinator.setUnsavedText(true, ["1 0"]);
    const asking = coordinator.askLastTextAsync();
    coordinator.startKeeping(["1 0"])([plan], true);
    coordinator.answer(ids[0], false);
    await asking;

    Assert.areEqual("1 0", coordinator.unacceptedLosses.join(","));
  }

  @TestMethod
  public async leavesTheQuestionOpenWhenOneOfItsDraftsGoesAndAnotherStays(): Promise<void> {
    const coordinator = new CloseCoordinator(() => true, 1);
    const asked = Promise.withResolvers<AbortSignal>();
    const reply = Promise.withResolvers<boolean>();
    coordinator.onUnsavedTextTimeout(signal => {
      asked.resolve(signal);
      return reply.promise;
    });
    coordinator.setUnsavedText(true, ["1 0", "2 0"]);

    const closing = coordinator.requestAsync();
    const signal = await asked.promise;
    coordinator.setUnsavedText(true, ["2 0"]);
    const isOpen = !signal.aborted;
    reply.resolve(true);

    Assert.areEqual("true true", `${isOpen} ${await closing}`);
  }
}
