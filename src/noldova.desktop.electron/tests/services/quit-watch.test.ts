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
import { QuitChoice, QuitWatch, SaveFailure } from "@noldova/desktop.electron";

import { FakeQuitPrompt } from "../fixtures/fake-quit-prompt.fixture.js";
import { FakeQuitWatchHost } from "../fixtures/fake-quit-watch-host.fixture.js";

class Watched {
  public readonly host: FakeQuitWatchHost = new FakeQuitWatchHost();
  public readonly prompt: FakeQuitPrompt = new FakeQuitPrompt();
  public readonly watch: QuitWatch = new QuitWatch(this.host, 2_000);
  public readonly chosen: QuitChoice[] = [];

  public constructor() {
    this.host.prompt = this.prompt;
    void this.watch.whenChosenAsync().then(t => this.chosen.push(t));
  }

  public get state(): string {
    return `${this.prompt.shown.join(",")} | ${this.chosen.join(",")} | ${this.watch.isChosen} ${this.watch.signal.aborted}`;
  }

  public static async runAsync(test: (watched: Watched) => Promise<void>): Promise<void> {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      await test(new Watched());
    }
    finally {
      mock.timers.reset();
    }
  }
}

@TestClass
export class QuitWatchTests {
  private static readonly FAILURES: readonly SaveFailure[] = [new SaveFailure("Notes couldn't save", "The disk is full.")];

  @TestMethod
  @TestData(QuitChoice.QuitNow)
  @TestData(QuitChoice.Cancel)
  public async tellsInTheWindowOnlyAfterItsLimitAndTakesTheAnswerOfThatWindowOnly(choice: QuitChoice): Promise<void> {
    await Watched.runAsync(async watched => {
      watched.watch.start();
      mock.timers.tick(1_999);
      const early = watched.state;
      mock.timers.tick(1);
      const shown = watched.state;
      const refused = [watched.watch.answer(new FakeQuitPrompt(), choice), watched.watch.answer(watched.prompt, "Wait"), watched.watch.answer(watched.prompt, null)];
      const isTaken = watched.watch.answer(watched.prompt, choice);
      await setImmediate();
      watched.watch.start();
      mock.timers.tick(2_000);

      Assert.areEqual(" |  | false false", early);
      Assert.areEqual("notice Busy |  | false false", shown);
      Assert.areEqual("false,false,false,true", [...refused, isTaken].join(","));
      Assert.areEqual(`notice Busy,none | ${choice} | true true`, watched.state);
      Assert.isFalse(watched.watch.answer(watched.prompt, choice));
      Assert.isFalse(watched.watch.hold());
      Assert.areEqual(0, watched.host.boxes.length);
    });
  }

  @TestMethod
  public async saysNothingOnceItEndedOrIsHeldAndTakesItsNoticeAwayThen(): Promise<void> {
    await Watched.runAsync(async watched => {
      watched.watch.start();
      const isHeld = watched.watch.hold();
      mock.timers.tick(5_000);
      const held = watched.state;
      watched.watch.start();
      mock.timers.tick(2_000);
      watched.watch.start();
      mock.timers.tick(2_000);
      const again = watched.state;
      watched.watch.end();
      watched.watch.start();
      watched.watch.end();
      mock.timers.tick(5_000);
      await setImmediate();

      Assert.isTrue(isHeld);
      Assert.areEqual(" |  | false false", held);
      Assert.areEqual("notice Busy |  | false false", again);
      Assert.areEqual("notice Busy,none |  | false false", watched.state);
    });
  }

  @TestMethod
  public async waitsOnWhileThePersonIsAskedSomethingElseAndTellsAfterwards(): Promise<void> {
    await Watched.runAsync(watched => {
      watched.host.isLeft = true;
      watched.watch.start();
      mock.timers.tick(2_000);
      mock.timers.tick(2_000);
      const asked = watched.state;
      watched.host.isLeft = false;
      mock.timers.tick(2_000);

      Assert.areEqual(" |  | false false", asked);
      Assert.areEqual("notice Busy |  | false false", watched.state);
      watched.watch.end();
      return Promise.resolve();
    });
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async asksInABoxOfItsOwnWithoutAWindowAndIgnoresTheAnswerOfABoxItTookAway(hasWindow: boolean): Promise<void> {
    await Watched.runAsync(async watched => {
      watched.prompt.canShow = false;
      watched.host.prompt = hasWindow ? watched.prompt : null;
      watched.watch.start();
      mock.timers.tick(2_000);
      watched.watch.hold();
      watched.host.answers[0]?.(QuitChoice.QuitNow);
      await setImmediate();
      const afterHeld = watched.chosen.length;
      watched.watch.start();
      mock.timers.tick(2_000);
      watched.host.answers[1]?.(QuitChoice.QuitNow);
      await setImmediate();

      Assert.areEqual("Busy,Busy", watched.host.boxes.join(","));
      Assert.areEqual("true,true", watched.host.signals.map(t => t.aborted).join(","));
      Assert.areEqual(0, afterHeld);
      Assert.areEqual("QuitNow", watched.chosen.join(","));
    });
  }

  @TestMethod
  public async asksAboutWhatWasNotSavedAndGoesOnEitherWay(): Promise<void> {
    await Watched.runAsync(async watched => {
      watched.watch.start();
      mock.timers.tick(2_000);
      const asking = watched.watch.askAsync(QuitWatchTests.FAILURES);
      mock.timers.tick(2_000);
      watched.watch.answer(watched.prompt, QuitChoice.Cancel);
      const first = await asking;
      const isForcedByCancel = watched.watch.isForced;
      const again = watched.watch.askAsync(QuitWatchTests.FAILURES);
      watched.watch.answer(watched.prompt, QuitChoice.QuitNow);
      const second = await again;
      const isForced = watched.watch.isForced;
      const before = watched.watch.isChosen;
      mock.timers.tick(2_000);
      await setImmediate();

      Assert.areEqual("Cancel,false,QuitNow,true,false", [first, isForcedByCancel, second, isForced, before].join(","));
      Assert.areEqual("notice Busy,none,notice Notes couldn't save,none,notice Notes couldn't save,none | QuitNow | true true", watched.state);
    });
  }

  @TestMethod
  public async countsAClosedWindowAndAQuitThatTakesOverAsCancel(): Promise<void> {
    await Watched.runAsync(async watched => {
      const isDismissed = watched.watch.dismiss(watched.prompt);
      const before = watched.watch.isChosen;
      const asking = watched.watch.askAsync(QuitWatchTests.FAILURES);
      watched.watch.leave();
      const left = await asking;
      const isChosenByAnswer = watched.watch.isChosen;
      watched.watch.leave();
      await setImmediate();

      Assert.areEqual("false,false,Cancel,false,true", [isDismissed, before, left, isChosenByAnswer, watched.watch.isChosen].join(","));
      Assert.areEqual("Cancel", watched.chosen.join(","));
    });
  }

  @TestMethod
  @TestData("end")
  @TestData("abort")
  public async coversAnotherQuestionOnlyWhileItsNoticeIsOpen(ending: string): Promise<void> {
    await Watched.runAsync(async watched => {
      const other = new AbortController();
      const unshown = await watched.watch.coverAsync(other.signal);
      watched.watch.start();
      mock.timers.tick(2_000);
      let isCovered = false;
      const covering = watched.watch.coverAsync(other.signal).then(t => {
        isCovered = t;
      });
      await setImmediate();
      const whileOpen = isCovered;
      if (ending === "end")
        watched.watch.end();
      else
        other.abort();
      await covering;
      watched.watch.end();

      Assert.areEqual("false,false,true", [unshown, whileOpen, isCovered].join(","));
    });
  }

  @TestMethod
  @TestData("before")
  @TestData("while told")
  public async quitsByItselfSoonOnceTheSystemShutsDownWhenNothingIsLost(when: string): Promise<void> {
    await Watched.runAsync(async watched => {
      if (when === "before")
        watched.watch.hurry();
      watched.watch.start();
      mock.timers.tick(2_000);
      if (when !== "before")
        watched.watch.hurry();
      mock.timers.tick(3_000);
      watched.watch.hurry();
      watched.watch.start();
      mock.timers.tick(1_999);
      const waiting = watched.state;
      mock.timers.tick(1);
      await setImmediate();

      Assert.areEqual("notice Busy |  | false false", waiting);
      Assert.areEqual("notice Busy,none | QuitNow | true true", watched.state);
    });
  }

  @TestMethod
  public async describesWhatWasNotSavedAgainOnceMoreIsLostAndNeverQuitsByItselfThen(): Promise<void> {
    await Watched.runAsync(async watched => {
      watched.host.failuresLoseText = false;
      const asking = watched.watch.askAsync(QuitWatchTests.FAILURES);
      watched.watch.hurry();
      watched.watch.refresh();
      const before = watched.prompt.shown.length;
      watched.host.failuresLoseText = true;
      watched.watch.refresh();
      const isLosing = watched.watch.losesText;
      watched.host.failuresLoseText = false;
      watched.watch.refresh();
      mock.timers.tick(60_000);
      const shown = watched.state;
      watched.watch.answer(watched.prompt, QuitChoice.Cancel);

      Assert.areEqual("1 false", `${before} ${isLosing}`);
      Assert.areEqual("notice Notes couldn't save,notice Notes couldn't save,notice Notes couldn't save |  | false false", shown);
      Assert.areEqual(QuitChoice.Cancel, await asking);
    });
  }

  @TestMethod
  public async takesQuitNowOnlyFromANoticeThatSaidWhatIsLostNow(): Promise<void> {
    await Watched.runAsync(async watched => {
      watched.watch.tellNow();
      watched.host.losesText = true;
      watched.watch.tellNow();
      const late = watched.watch.answer(watched.prompt, QuitChoice.QuitNow, []);
      const isOpen = !watched.watch.isChosen;
      const seen = watched.watch.answer(watched.prompt, QuitChoice.QuitNow, watched.host.describeWait().losses);
      await setImmediate();

      Assert.areEqual("false true true 1", `${late} ${isOpen} ${seen} ${watched.host.accepted}`);
      Assert.areEqual(QuitChoice.QuitNow, await watched.watch.whenChosenAsync());
    });
  }

  @TestMethod
  @TestData("one more text", "b 1,c 1", false)
  @TestData("the same text lost again after it was kept", "b 1,a 1", false)
  @TestData("another text of the same window", "b 2", false)
  @TestData("one text less", "", true)
  @TestData("the same", "b 1", true)
  public async takesQuitNowOnlyWhileEverythingLostWasLostInTheNoticeThatWasAnswered(_then: string, losses: string, isTaken: boolean): Promise<void> {
    await Watched.runAsync(async watched => {
      watched.host.losesText = true;
      watched.host.losses = ["b 1"];
      watched.watch.tellNow();
      watched.host.losses = losses.split(",").filter(t => t.length > 0);

      const taken = watched.watch.answer(watched.prompt, QuitChoice.QuitNow, ["b 1"]);
      await setImmediate();

      Assert.areEqual(`${isTaken} ${isTaken} ${isTaken ? 1 : 0}`, `${taken} ${watched.watch.isChosen} ${watched.host.accepted}`);
      watched.watch.leave();
    });
  }

  @TestMethod
  public async asksAgainWithoutAWindowWhenMoreIsLostThanItsBoxSaid(): Promise<void> {
    await Watched.runAsync(async watched => {
      watched.host.prompt = null;
      watched.host.losesText = true;
      watched.host.losses = ["b 1"];
      watched.watch.tellNow();
      watched.host.losses = ["b 1", "a 1"];
      watched.host.answers[0]?.(QuitChoice.QuitNow);
      await setImmediate();
      const states = [`${watched.host.answers.length} ${watched.watch.isChosen}`];
      watched.host.answers[1]?.(QuitChoice.QuitNow);
      await setImmediate();
      states.push(`${watched.host.answers.length} ${watched.watch.isChosen}`);

      Assert.areEqual("2 false,2 true", states.join(","));
    });
  }

  @TestMethod
  public async agreesToNoLossWhenTheNoticeSaidThatNothingIsLost(): Promise<void> {
    await Watched.runAsync(async watched => {
      watched.watch.tellNow();
      const taken = watched.watch.answer(watched.prompt, QuitChoice.QuitNow, []);
      await setImmediate();

      Assert.areEqual("true 0", `${taken} ${watched.host.accepted}`);
    });
  }

  @TestMethod
  public async asksAgainInsteadOfQuittingByItselfOnceNewTextIsLostAfterQuitNow(): Promise<void> {
    await Watched.runAsync(async watched => {
      watched.host.failuresLoseText = false;
      const asking = watched.watch.askAsync(QuitWatchTests.FAILURES);
      watched.watch.answer(watched.prompt, QuitChoice.QuitNow, []);
      await asking;
      watched.host.losesNew = true;
      watched.host.losesText = true;
      mock.timers.tick(2_000);
      const isOpen = !watched.watch.isChosen && watched.watch.losesText;
      watched.watch.answer(watched.prompt, QuitChoice.Cancel);

      Assert.isTrue(isOpen);
      Assert.areEqual(QuitChoice.Cancel, await watched.watch.whenChosenAsync());
    });
  }

  @TestMethod
  public async tellsAtOnceOnlyWhileNothingIsShownOrChosen(): Promise<void> {
    await Watched.runAsync(async watched => {
      watched.watch.start();
      watched.watch.tellNow();
      watched.watch.tellNow();
      mock.timers.tick(2_000);
      watched.watch.answer(watched.prompt, QuitChoice.Cancel);
      watched.watch.tellNow();
      await setImmediate();

      Assert.areEqual("notice Busy,none | Cancel | true true", watched.state);
    });
  }

  @TestMethod
  public async describesAShownWaitAgainOnceTextIsKeptAndQuitsByItselfOnlyWhileNothingIsLost(): Promise<void> {
    await Watched.runAsync(async watched => {
      watched.host.losesText = true;
      watched.watch.hurry();
      watched.watch.refresh();
      watched.watch.start();
      mock.timers.tick(2_000);
      watched.host.losesText = false;
      watched.watch.refresh();
      mock.timers.tick(4_999);
      watched.host.losesText = true;
      watched.watch.refresh();
      mock.timers.tick(60_000);
      const losing = watched.state;
      watched.host.losesText = false;
      watched.watch.refresh();
      mock.timers.tick(5_000);
      await setImmediate();
      watched.watch.refresh();

      Assert.areEqual("notice Busy,notice Busy,notice Busy |  | false false", losing);
      Assert.areEqual("notice Busy,notice Busy,notice Busy,notice Busy,none | QuitNow | true true", watched.state);
    });
  }

  @TestMethod
  public async leavesAFailuresNoticeAndTheSystemsOwnBoxAsTheyAreWhenTextIsKept(): Promise<void> {
    await Watched.runAsync(async watched => {
      const asking = watched.watch.askAsync(QuitWatchTests.FAILURES);
      watched.watch.refresh();
      const failing = watched.state;
      watched.watch.answer(watched.prompt, QuitChoice.Cancel);
      await asking;
      watched.host.prompt = null;
      mock.timers.tick(2_000);
      watched.watch.refresh();

      Assert.areEqual("notice Notes couldn't save |  | false false", failing);
      Assert.areEqual("Busy", watched.host.boxes.join(","));
    });
  }

  @TestMethod
  public async waitsForThePersonDuringAShutdownWhenSomethingIsLostOrTheyAnswerFirst(): Promise<void> {
    await Watched.runAsync(async watched => {
      watched.watch.hurry();
      const asking = watched.watch.askAsync(QuitWatchTests.FAILURES);
      mock.timers.tick(60_000);
      const unsaved = watched.state;
      watched.watch.answer(watched.prompt, QuitChoice.Cancel);
      const answer = await asking;
      watched.host.losesText = true;
      mock.timers.tick(2_000);
      mock.timers.tick(60_000);
      const losing = watched.state;
      watched.watch.end();
      watched.host.losesText = false;
      watched.watch.start();
      mock.timers.tick(2_000);
      watched.watch.answer(watched.prompt, QuitChoice.Cancel);
      mock.timers.tick(5_000);
      await setImmediate();

      Assert.areEqual("notice Notes couldn't save |  | false false", unsaved);
      Assert.areEqual(QuitChoice.Cancel, answer);
      Assert.areEqual("notice Notes couldn't save,none,notice Busy |  | false false", losing);
      Assert.areEqual("notice Notes couldn't save,none,notice Busy,none,notice Busy,none | Cancel | true true", watched.state);
    });
  }

  @TestMethod
  public async asksAgainWhatIsLostBeforeItQuitsByItselfDuringAShutdown(): Promise<void> {
    await Watched.runAsync(async watched => {
      watched.watch.hurry();
      watched.watch.start();
      mock.timers.tick(2_000);
      watched.host.losesText = true;
      mock.timers.tick(5_000);
      mock.timers.tick(60_000);
      await setImmediate();
      const losing = `${watched.state} ${watched.watch.losesText}`;
      watched.host.losesText = false;
      watched.watch.refresh();
      mock.timers.tick(5_000);
      await setImmediate();

      Assert.areEqual("notice Busy,notice Busy |  | false false true", losing);
      Assert.areEqual("notice Busy,notice Busy,notice Busy,none | QuitNow | true true", watched.state);
    });
  }

  @TestMethod
  public async tellsAgainOnlyWhenWhatIsLostChangedAndInItsOwnBoxWithoutAWindow(): Promise<void> {
    await Watched.runAsync(async watched => {
      watched.watch.refresh();
      watched.host.prompt = null;
      watched.watch.start();
      mock.timers.tick(2_000);
      watched.watch.refresh();
      const same = watched.host.boxes.length;
      watched.host.losesText = true;
      watched.watch.refresh();
      let isClear = false;
      const clear = watched.watch.whenNothingIsLostAsync().then(() => {
        isClear = true;
      });
      await setImmediate();
      const whileLosing = isClear;
      watched.host.answers[0]?.(QuitChoice.QuitNow);
      watched.host.answers[1]?.(QuitChoice.Cancel);
      await clear;

      Assert.areEqual("1,2,false", [same, watched.host.boxes.length, whileLosing].join(","));
      Assert.areEqual("true,true", watched.host.signals.map(t => t.aborted).join(","));
      Assert.areEqual(" | Cancel | true true", watched.state);
    });
  }

  @TestMethod
  public async leavesWhatWasSentOnItsWayWhileItsNoticeLosesNothingAndKeepsTheNoticeToSendAgain(): Promise<void> {
    await Watched.runAsync(watched => {
      watched.watch.start();
      mock.timers.tick(1_000);
      const first = watched.watch.send();
      mock.timers.tick(1_000);
      mock.timers.tick(60_000);
      const told = first.aborted;
      const second = watched.watch.send();
      const shown = watched.state;
      mock.timers.tick(60_000);
      const again = second.aborted;
      watched.watch.answer(watched.prompt, QuitChoice.Cancel);

      Assert.areEqual("false,false,true", [told, again, second.aborted].join(","));
      Assert.areEqual("notice Busy |  | false false", shown);
      return Promise.resolve();
    });
  }

  @TestMethod
  @TestData("before its notice")
  @TestData("while its notice is shown")
  public async takesBackWhatWasSentOnceItsNoticeSaysThatTextIsLostAlsoWhenThatStarts(when: string): Promise<void> {
    await Watched.runAsync(watched => {
      const isBefore = when === "before its notice";
      watched.host.losesText = isBefore;
      const sent = watched.watch.send();
      mock.timers.tick(1_999);
      const early = sent.aborted;
      mock.timers.tick(1);
      const told = sent.aborted;
      watched.host.losesText = true;
      watched.watch.refresh();

      Assert.areEqual(`false,${isBefore},true`, [early, told, sent.aborted].join(","));
      Assert.areEqual(isBefore ? "notice Busy |  | false false" : "notice Busy,notice Busy |  | false false", watched.state);
      watched.watch.leave();
      return Promise.resolve();
    });
  }
}
