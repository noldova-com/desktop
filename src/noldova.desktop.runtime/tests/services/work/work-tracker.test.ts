/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { CommandRun, QualifiedName, WaitingItem, WorkKind } from "@noldova/desktop.protocol";
import { WorkTracker } from "@noldova/desktop.runtime";

@TestClass
export class WorkTrackerTests {
  @TestMethod
  public tracksWorkUntilItIsDisposed(): void {
    let changes = 0;
    const tracker = new WorkTracker(() => changes++);
    Assert.isTrue(tracker.isEmpty);

    const indexing = tracker.begin("Indexing the project");
    const running = tracker.begin("Running the tests");

    Assert.isFalse(tracker.isEmpty);
    Assert.areEqual("Indexing the project,Running the tests", tracker.descriptions.join(","));
    Assert.areEqual([indexing.id, running.id].join(","), tracker.ids.join(","));
    Assert.areNotEqual(indexing.id, running.id);
    indexing[Symbol.dispose]();
    indexing[Symbol.dispose]();
    Assert.areEqual("Running the tests", tracker.descriptions.join(","));
    const report = tracker.report;
    running[Symbol.dispose]();
    Assert.isTrue(tracker.isEmpty);
    Assert.areEqual(4, changes);
    Assert.areEqual("Running the tests|3", `${report.descriptions.join(",")}|${report.sequence}`);
    Assert.areEqual(4, tracker.report.sequence);
  }

  @TestMethod
  public abortsAndEndsOnlyTheItemsOfOneOwner(): void {
    let changes = 0;
    const tracker = new WorkTracker(() => changes++);
    const shell = tracker.begin("Backing up");
    const saving = tracker.begin("Saving the notes", "notes");
    const indexing = tracker.begin("Indexing the notes", "notes");
    const syncing = tracker.begin("Syncing the tasks", "tasks");

    tracker.endOwnedBy("notes");
    tracker.endOwnedBy("notes");
    saving[Symbol.dispose]();

    Assert.areEqual("Backing up,Syncing the tasks", tracker.descriptions.join(","));
    Assert.isTrue(saving.signal.aborted);
    Assert.isTrue(indexing.signal.aborted);
    Assert.isFalse(shell.signal.aborted);
    Assert.isFalse(syncing.signal.aborted);
    Assert.areEqual(5, changes);
  }

  @TestMethod
  public countsTheWorkOfEachKindOnceOneIsNamedAndLeavesOutWhatHasNone(): void {
    const tracker = new WorkTracker(() => undefined);
    tracker.begin("Indexing the project");
    const plain = tracker.report.counts;
    const command = tracker.begin("Build", "terminal", new WorkKind("command", "commands"));
    tracker.begin("Reply", "chat", new WorkKind("reply", "replies"));
    tracker.begin("Lint", "terminal", new WorkKind("command", "commands"));
    tracker.begin("Waiting for Lint", "chat", null);

    const counted = tracker.report;
    command[Symbol.dispose]();

    Assert.isNull(plain);
    Assert.areEqual("1 task,2 command,1 reply", counted.running.map(t => `${t.count} ${t.kind.one}`).join(","));
    Assert.areEqual("Indexing the project,Build,Reply,Lint,Waiting for Lint", counted.descriptions.join(","));
    Assert.areEqual("1 task,1 reply,1 command", tracker.report.running.map(t => `${t.count} ${t.kind.one}`).join(","));
  }

  @TestMethod
  public listsWhatWaitsOldestFirstUntilItsHandleIsDisposedOrItsOwnerEnds(): void {
    let changes = 0;
    const tracker = new WorkTracker(() => changes++);
    const first = tracker.wait(WorkTrackerTests.item("First"));
    tracker.wait(WorkTrackerTests.item("Second"), "notes");
    tracker.wait(WorkTrackerTests.item("Third"), "tasks");

    const all = tracker.report;
    first[Symbol.dispose]();
    first[Symbol.dispose]();
    tracker.endOwnedBy("notes");

    Assert.isTrue(tracker.isEmpty);
    Assert.areEqual("First,Second,Third", all.waiting.map(t => t.title).join(","));
    Assert.areEqual("Third", tracker.report.waiting.map(t => t.title).join(","));
    Assert.areEqual("5 5", `${changes} ${tracker.report.sequence}`);
  }

  @TestMethod
  public cancelsEveryItem(): void {
    const tracker = new WorkTracker(() => undefined);
    const first = tracker.begin("first");
    const second = tracker.begin("second");

    tracker.cancelAll();

    Assert.isTrue(first.signal.aborted);
    Assert.isTrue(second.signal.aborted);
    Assert.isFalse(tracker.isEmpty);
  }

  private static item(title: string): WaitingItem {
    return new WaitingItem(title, new CommandRun(QualifiedName.parse("notes.open"), null));
  }
}
