/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { CommandRun, LauncherEntry, LauncherReport, QualifiedName } from "@noldova/desktop.protocol";

@TestClass
export class LauncherReportTests {
  private static readonly ENTRY: LauncherEntry = new LauncherEntry(QualifiedName.parse("notes.newNote"), "New note", new CommandRun(QualifiedName.parse("notes.create"), null));

  @TestMethod
  public keepsItsEntriesAndSequenceOnTheWire(): void {
    const copy = LauncherReport.fromJson(new LauncherReport([LauncherReportTests.ENTRY], 3).toJson());

    Assert.areEqual("New note", copy.entries.map(t => t.title).join(","));
    Assert.areEqual(3, copy.sequence);
    Assert.areEqual(0, new LauncherReport([]).sequence);
  }

  @TestMethod
  public keepsItsOwnCopyOfTheEntries(): void {
    const entries = [LauncherReportTests.ENTRY];
    const report = new LauncherReport(entries);
    entries.pop();

    Assert.areEqual(1, report.entries.length);
  }

  @TestMethod
  public isNewerThanNoneAndThanALowerSequence(): void {
    const report = new LauncherReport([], 2);

    Assert.isTrue(report.isNewerThan(null));
    Assert.isTrue(report.isNewerThan(new LauncherReport([], 1)));
    Assert.isFalse(report.isNewerThan(new LauncherReport([], 2)));
  }

  @TestMethod
  public refusesASequenceThatIsNoWholeNumberFromZeroAndNamesAnInvalidEntry(): void {
    for (const sequence of [-1, 0.5])
      Assert.areEqual("sequence", Assert.throws(() => new LauncherReport([], sequence), ArgumentException).parameterName);
    Assert.areEqual("$.entries[0].title", Assert.throws(() => LauncherReport.fromJson({ entries: [{ ...LauncherReportTests.ENTRY.toJson(), title: " " }], sequence: 0 }), JsonException).path);
  }
}
