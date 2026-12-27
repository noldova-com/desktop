/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { QuitNotice, SaveFailure } from "@noldova/desktop.electron";

@TestClass
export class QuitNoticeTests {
  @TestMethod
  public saysWhyAQuitOrACloseWaitsAndWarnsAboutUnsavedText(): void {
    const notices = [QuitNotice.ofWait(true, false), QuitNotice.ofWait(true, true), QuitNotice.ofWait(false, false), QuitNotice.ofWait(false, true)];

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

    const notices = [QuitNotice.ofFailures(true, [notes]), QuitNotice.ofFailures(false, [notes, tasks])];

    Assert.areEqual([
      "Notes couldn't save: The disk is full. If you quit now, what couldn't be saved is lost. [Quit now] true",
      "Noldova Desktop Sample couldn't save everything: Notes couldn't save: The disk is full. Tasks couldn't save: The file is locked. If you close it now, what couldn't be saved is lost. [Close now] true"
    ].join("\n"), notices.map(t => QuitNoticeTests.read(t)).join("\n"));
  }

  @TestMethod
  public keepsItsOwnCopyOfTheParagraphsAndWritesItselfAsJson(): void {
    const paragraphs = ["One."];

    const notice = new QuitNotice("Busy", paragraphs, "Quit now", true);
    paragraphs.push("Two.");

    Assert.areEqual(JSON.stringify({ title: "Busy", paragraphs: ["One."], quitText: "Quit now", losesText: true }), JSON.stringify(notice.toJson()));
  }

  private static read(notice: QuitNotice): string {
    return `${notice.title}: ${notice.paragraphs.join(" ")} [${notice.quitText}] ${notice.losesText}`;
  }
}
