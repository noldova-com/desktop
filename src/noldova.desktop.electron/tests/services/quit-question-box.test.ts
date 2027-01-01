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

import { QuitNotice } from "../../src/models/quit-notice.js";
import { QuitQuestion } from "../../src/models/quit-question.js";
import { OpenWindow } from "../../src/services/open-window.js";
import { QuitQuestionBox } from "../../src/services/quit-question-box.js";
import { FakeCloseGuard } from "../fixtures/fake-close-guard.fixture.js";
import { FakeDialogHost } from "../fixtures/fake-dialog-host.fixture.js";
import { FakeDisplayHost } from "../fixtures/fake-display-host.fixture.js";
import { FakeMainProcessLog } from "../fixtures/fake-main-process-log.fixture.js";
import { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";

class Asked {
  public readonly window: FakeMainProcessWindow = new FakeMainProcessWindow({}, 7);
  public readonly log: FakeMainProcessLog = new FakeMainProcessLog();
  public readonly open: OpenWindow = new OpenWindow(this.window, new FakeDisplayHost(), this.log, new FakeCloseGuard(), "win32");
  public readonly dialog: FakeDialogHost = new FakeDialogHost();
  public readonly answers: string[] = [];

  public constructor() {
    new QuitQuestionBox(this.open, this.dialog, this.log, (t, u) => void this.answers.push(u === 0 ? t : `${t} ${u}`), 5_000, 1_000);
  }

  public get boxes(): string[] {
    return this.dialog.boxes.map(t => `${t.windowId} ${t.options.message} | ${t.options.detail} | ${JSON.stringify(t.options.buttons)} ${t.options.defaultId} ${t.options.cancelId}`);
  }

  public get isAborted(): string {
    return this.dialog.boxes.map(t => t.options.signal?.aborted).join(",");
  }

  public async chooseAsync(response: number): Promise<void> {
    this.dialog.pendingBoxes.at(-1)?.({ response, checkboxChecked: false });
    await setImmediate();
  }
}

@TestClass
export class QuitQuestionBoxTests {
  private static readonly WORK: readonly string[] = ["Indexing the project"];

  @TestMethod
  @TestData(0, "Wait")
  @TestData(1, "Stop")
  @TestData(2, "Cancel")
  @TestData(9, "Cancel")
  public async asksInItsOwnBoxOnceThePageHasntShownTheQuestionInTime(response: number, expected: string): Promise<void> {
    const asked = new Asked();
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      asked.open.show(new QuitQuestion(QuitQuestionBoxTests.WORK, false, false));
      mock.timers.tick(4_999);
      const before = asked.boxes.length;
      mock.timers.tick(1);
      await asked.chooseAsync(response);

      Assert.areEqual(0, before);
      Assert.areEqual('7 Work is still running | Noldova Desktop Sample is still working on:\n• Indexing the project\n\nWait for it to finish, or stop it now. | ["Wait, then quit","Stop the work and quit","Cancel"] 0 2',
        asked.boxes.join("\n"));
      Assert.areEqual(expected, asked.answers.join(","));
      Assert.isTrue(asked.log.lines.includes("The window's page didn't show the question about work in progress within 5 s, so a message box asks it."));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async asksWhyItIsNotQuitYetInItsOwnBoxSoonerThanAboutWork(): Promise<void> {
    const asked = new Asked();
    const notice = new QuitNotice("Busy", ["Wait."], "Quit now", false);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      asked.open.show(new QuitQuestion([], false, false, notice));
      mock.timers.tick(999);
      const before = asked.boxes.length;
      mock.timers.tick(1);
      await asked.chooseAsync(0);
      asked.open.show(null);
      asked.open.show(new QuitQuestion([], false, false, notice));
      mock.timers.tick(1_000);
      asked.open.show(null);
      await setImmediate();

      Assert.areEqual(0, before);
      Assert.areEqual('7 Busy | Wait. | ["Quit now","Cancel"] 0 1\n7 Busy | Wait. | ["Quit now","Cancel"] 0 1', asked.boxes.join("\n"));
      Assert.areEqual("QuitNow", asked.answers.join(","));
      Assert.isTrue(asked.log.lines.includes("The window's page didn't show why it isn't closed yet within 1 s, so a message box shows it."));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public leavesTheQuestionToThePageThatShowedItUntilTheNextQuit(): void {
    const asked = new Asked();
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      asked.open.markQuestionShown();
      asked.open.show(new QuitQuestion(QuitQuestionBoxTests.WORK, false, false));
      asked.open.markQuestionShown();
      mock.timers.tick(5_000);
      asked.open.show(new QuitQuestion(QuitQuestionBoxTests.WORK, true, false));
      mock.timers.tick(5_000);
      const first = asked.boxes.length;
      asked.open.show(null);
      asked.open.show(new QuitQuestion(QuitQuestionBoxTests.WORK, false, false));
      mock.timers.tick(5_000);

      Assert.areEqual("0,1", [first, asked.boxes.length].join(","));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async takesItsBoxAwayWithoutAnAnswerOnceThePageShowsTheQuestionOrItEnds(isShown: boolean): Promise<void> {
    const asked = new Asked();
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      asked.open.show(new QuitQuestion(QuitQuestionBoxTests.WORK, false, false));
      mock.timers.tick(5_000);
      if (isShown)
        asked.open.markQuestionShown();
      else
        asked.open.show(null);
      await asked.chooseAsync(1);
      if (isShown)
        asked.open.show(new QuitQuestion(["Saving the notes"], false, false));
      mock.timers.tick(5_000);

      Assert.areEqual("true", asked.isAborted);
      Assert.areEqual(0, asked.answers.length);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public asksOnceWhenThePageThatShowedTheQuestionStopsOrIsLoadedAgain(isCrashed: boolean): void {
    const asked = new Asked();
    const leave = (): void => {
      if (isCrashed)
        asked.window.webContents.goAway("crashed", 1);
      asked.window.webContents.startLoading();
    };
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      leave();
      mock.timers.tick(5_000);
      const beforeAnyQuestion = asked.boxes.length;
      asked.open.show(new QuitQuestion(QuitQuestionBoxTests.WORK, false, false));
      asked.open.markQuestionShown();
      mock.timers.tick(5_000);
      const whileShown = asked.boxes.length;
      leave();
      mock.timers.tick(4_999);
      const early = asked.boxes.length;
      mock.timers.tick(1);
      const late = asked.boxes.length;
      leave();
      mock.timers.tick(5_000);

      Assert.areEqual("0,0,0,1,1", [beforeAnyQuestion, whileShown, early, late, asked.boxes.length].join(","));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async takesItsBoxAwayWhenTheWindowIsGone(): Promise<void> {
    const asked = new Asked();
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      asked.open.show(new QuitQuestion(QuitQuestionBoxTests.WORK, false, false));
      mock.timers.tick(5_000);
      asked.window.destroy();
      const isTold = asked.open.show(new QuitQuestion(["Saving the notes"], false, false));
      await setImmediate();

      Assert.areEqual("false,true,0", [isTold, asked.isAborted, asked.answers.length].join(","));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async keepsOneBoxWhileTheWorkChangesAndAsksAgainAtOnceWhileItWaitsForAnUpdate(): Promise<void> {
    const asked = new Asked();
    const many = ["One", "Two", "Three", "Four", "Five", "Six", "Seven"];
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      asked.open.show(new QuitQuestion(["One"], false, true));
      asked.open.show(new QuitQuestion(many, false, true));
      const early = asked.boxes.length;
      mock.timers.tick(5_000);
      asked.open.show(new QuitQuestion(["Two"], false, true));
      const whileOpen = asked.boxes.length;
      await asked.chooseAsync(0);
      asked.open.show(new QuitQuestion(["Two"], true, true));
      asked.open.show(new QuitQuestion(["Three"], true, true));
      await asked.chooseAsync(1);
      asked.open.show(new QuitQuestion(["Three"], true, false));

      Assert.areEqual("0,1", [early, whileOpen].join(","));
      Assert.areEqual([
        '7 Work is still running | Noldova Desktop Sample is still working on:\n• One\n• Two\n• Three\n• Four\n• Five\nand 2 more\n\nWait for it to finish, or stop it now. | ["Wait, then update","Stop the work and update","Cancel"] 0 2',
        '7 Waiting for the work to finish | Noldova Desktop Sample updates when this work finishes:\n• Two | ["Cancel","Stop the work and update"] 0 0',
        '7 Waiting for the work to finish | Noldova Desktop Sample quits when this work finishes:\n• Three | ["Cancel","Stop the work and quit"] 0 0'
      ].join("\n"), asked.boxes.join("\n"));
      Assert.areEqual("Wait,Stop", asked.answers.join(","));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async asksAgainInANewBoxWhenWhatWouldBeLostChangesAndSaysWhichQuestionWasAnswered(): Promise<void> {
    const asked = new Asked();
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      asked.open.show(new QuitQuestion([], false, false, new QuitNotice("Busy", ["Wait."], "Quit now", false), 1));
      mock.timers.tick(1_000);
      asked.open.show(new QuitQuestion([], false, false, new QuitNotice("Busy", ["Lost."], "Quit now", true), 2));
      asked.dialog.pendingBoxes.at(0)?.({ response: 0, checkboxChecked: false });
      await asked.chooseAsync(1);

      Assert.areEqual("true,false", asked.isAborted);
      Assert.areEqual("QuitNow 2", asked.answers.join(","));
    }
    finally {
      mock.timers.reset();
    }
  }
}
