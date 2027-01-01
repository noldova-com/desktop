/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { KeptModuleText, QuitNotice, SaveFailure } from "@noldova/desktop.electron";
import { KeptText } from "@noldova/desktop.protocol";

@TestClass
export class QuitNoticeTests {
  @TestMethod
  public saysWhyAQuitOrACloseWaitsAndWarnsAboutUnsavedText(): void {
    const notices = [QuitNotice.ofWait(true, false, []), QuitNotice.ofWait(true, true, []), QuitNotice.ofWait(false, false, []), QuitNotice.ofWait(false, true, [])];

    Assert.areEqual([
      "Noldova Desktop Sample can't quit yet: It's very busy and hasn't saved everything. You can wait, or quit now. Work that is still running stops. [Quit now] false",
      "Noldova Desktop Sample can't quit yet: It's very busy and hasn't saved everything. You can wait, or quit now. Work that is still running stops. Text that isn't saved yet will be lost. Copy it first if you need it. [Quit now] true",
      "This window can't close yet: Noldova Desktop Sample is very busy and hasn't saved everything. You can wait, or close it now. [Close now] false",
      "This window can't close yet: Noldova Desktop Sample is very busy and hasn't saved everything. You can wait, or close it now. Text that isn't saved yet will be lost. Copy it first if you need it. [Close now] true"
    ].join("\n"), notices.map(t => QuitNoticeTests.read(t)).join("\n"));
  }

  @TestMethod
  public saysWhatCouldNotBeSavedUnderTheOneReasonsTitleOrListsSeveral(): void {
    const notes = new SaveFailure("Notes couldn't save", "The disk is full.");
    const tasks = new SaveFailure("Tasks couldn't save", "The file is locked.");

    const notices = [QuitNotice.ofFailures(true, true, [notes], []), QuitNotice.ofFailures(false, false, [notes, tasks], [])];

    Assert.areEqual([
      "Notes couldn't save: The disk is full. If you quit now, what couldn't be saved is lost. [Quit now] true",
      "Noldova Desktop Sample couldn't save everything: Notes couldn't save: The disk is full. Tasks couldn't save: The file is locked. If you close it now, what couldn't be saved is lost. [Close now] true"
    ].join("\n"), notices.map(t => QuitNoticeTests.read(t)).join("\n"));
  }

  @TestMethod
  public namesTheTextsThatAreKeptForNextTimeAndWarnsOnlyAboutTheRest(): void {
    const plan = QuitNoticeTests.kept("“Plan”", false);
    const list = QuitNoticeTests.kept("“List”", true);
    const saved = new SaveFailure("Notes couldn't save", "The disk is full.", true);
    const many = Array.from({ length: 7 }, (_, t) => QuitNoticeTests.kept(`“${t}”`, false));

    const notices = [QuitNotice.ofWait(true, false, [plan, plan]), QuitNotice.ofWait(false, true, [list]), QuitNotice.ofFailures(true, false, [saved], [plan]),
      QuitNotice.ofFailures(true, false, [saved, new SaveFailure("Tasks couldn't save", "Locked.")], [plan]), QuitNotice.ofFailures(true, true, [saved], [plan])];
    const counts = [many.slice(0, 5), many.slice(0, 6), many].map(t => QuitNotice.ofWait(true, false, t).paragraphs.slice(2)).map(t => `${t.length} ${t.at(-1)}`);

    Assert.areEqual([
      "Noldova Desktop Sample can't quit yet: It's very busy and hasn't saved everything. You can wait, or quit now. Work that is still running stops. Your note “Plan” is kept for next time. [Quit now] false",
      "This window can't close yet: Noldova Desktop Sample is very busy and hasn't saved everything. You can wait, or close it now. Your note “List” is kept for next time. Its attached files aren't kept. Text that isn't saved yet will be lost. Copy it first if you need it. [Close now] true",
      "Notes couldn't save: The disk is full. Your note “Plan” is kept for next time. [Quit now] false",
      "Noldova Desktop Sample couldn't save everything: Notes couldn't save: The disk is full. Tasks couldn't save: Locked. Your note “Plan” is kept for next time. If you quit now, what couldn't be saved is lost. [Quit now] true",
      "Notes couldn't save: The disk is full. Your note “Plan” is kept for next time. If you quit now, what couldn't be saved is lost. [Quit now] true"
    ].join("\n"), notices.map(t => QuitNoticeTests.read(t)).join("\n"));
    Assert.areEqual("5 Your note “4” is kept for next time.|6 1 more text is kept for next time.|6 2 more texts are kept for next time.", counts.join("|"));
  }

  @TestMethod
  public keepsItsOwnCopyOfTheParagraphsAndWritesItselfAsJson(): void {
    const paragraphs = ["One."];

    const notice = new QuitNotice("Busy", paragraphs, "Quit now", true);
    paragraphs.push("Two.");

    Assert.areEqual(JSON.stringify({ title: "Busy", paragraphs: ["One."], quitText: "Quit now", losesText: true }), JSON.stringify(notice.toJson()));
  }

  private static kept(title: string, hasFiles: boolean): KeptModuleText {
    return new KeptModuleText("notes", new KeptText(title, `Your note ${title}`, "Ship it.", hasFiles), "main");
  }

  private static read(notice: QuitNotice): string {
    return `${notice.title}: ${notice.paragraphs.join(" ")} [${notice.quitText}] ${notice.losesText}`;
  }

  @TestMethod
  @TestData("", "Text isn't saved. If you quit now, it's lost.")
  @TestData("Plan", "Text in the window \"Plan\" isn't saved. If you quit now, it's lost.")
  @TestData("Plan,Note", "Text in the window \"Plan\" and 1 more window isn't saved. If you quit now, it's lost.")
  @TestData("Plan,Note,Draft", "Text in the window \"Plan\" and 2 more windows isn't saved. If you quit now, it's lost.")
  public asksWhetherToQuitWithoutTextThatCannotBeKept(windows: string, text: string): void {
    const notice = QuitNotice.ofLoss(windows.split(",").filter(t => t.length > 0), [], ["main 1"]);

    Assert.areEqual(JSON.stringify({ title: "Quit Noldova Desktop Sample?", paragraphs: [text], quitText: "Quit anyway", losesText: true }), JSON.stringify(notice.toJson()));
    Assert.areEqual("main 1,", [notice, QuitNotice.ofLoss([], [])].map(t => t.losses.join("+")).join(","));
  }

  @TestMethod
  public namesItsLossesForTheAppAloneAndNoneWhenNoneAreGiven(): void {
    const failures = [new SaveFailure("Notes couldn't save", "The disk is full."), new SaveFailure("Tasks couldn't save", "Locked.")];
    const notices = [QuitNotice.ofWait(true, true, [], ["main 1"]), QuitNotice.ofWait(true, true, []), QuitNotice.ofFailures(true, true, failures.slice(1), [], ["main 2"]),
      QuitNotice.ofFailures(true, true, failures, [], ["main 3"]), QuitNotice.ofFailures(true, true, failures, [])];

    Assert.areEqual("main 1,,main 2,main 3,", notices.map(t => t.losses.join("+")).join(","));
    Assert.isTrue(notices.every(t => !("losses" in t.toJson())));
  }
}
