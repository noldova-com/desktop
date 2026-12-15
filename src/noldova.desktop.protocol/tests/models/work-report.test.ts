/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonException, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { CommandRun, QualifiedName, WaitingItem, WorkCount, WorkKind, WorkReport } from "@noldova/desktop.protocol";

@TestClass
export class WorkReportTests {
  @TestMethod
  public keepsItsDescriptionsInOrderAndMayBeEmpty(): void {
    const descriptions = ["Indexing the project", "Saving the notes"];
    const report = new WorkReport(descriptions, 4);
    descriptions.pop();

    const copy = WorkReport.fromJson(JsonReader.parse(JSON.stringify(report.toJson())).toJson());

    Assert.areEqual("Indexing the project,Saving the notes|4", `${copy.descriptions.join(",")}|${copy.sequence}`);
    Assert.areEqual(0, WorkReport.fromJson({ descriptions: [], sequence: 0 }).descriptions.length);
    Assert.areEqual(0, new WorkReport([]).sequence);
  }

  @TestMethod
  public keepsWhatItCountsAndWhatWaitsOnTheWireAndLeavesThemOutWhenThereIsNone(): void {
    const counts = [new WorkCount(new WorkKind("command", "commands"), 35)];
    const waiting = [new WaitingItem("A note needs a name", new CommandRun(QualifiedName.parse("notes.open"), null))];
    const report = new WorkReport(["Build"], 1, counts, waiting);
    counts.pop();
    waiting.pop();

    const copy = WorkReport.fromJson(JsonReader.parse(JSON.stringify(report.toJson())).toJson());

    Assert.areEqual("35 commands", copy.running.map(t => `${t.count} ${t.kind.many}`).join(","));
    Assert.areEqual("A note needs a name", copy.waiting.map(t => t.title).join(","));
    Assert.areEqual("{\"descriptions\":[\"Build\"],\"sequence\":0}", JSON.stringify(new WorkReport(["Build"]).toJson()));
  }

  @TestMethod
  public countsEveryPieceAsATaskWhenNoKindIsNamed(): void {
    Assert.areEqual("2 tasks", WorkReport.fromJson({ descriptions: ["Build", "Lint"], sequence: 1 }).running.map(t => `${t.count} ${t.kind.many}`).join(","));
    Assert.areEqual(0, new WorkReport([]).running.length);
    Assert.areEqual(0, new WorkReport(["Waiting for the build"], 1, []).running.length);
  }

  @TestMethod
  public isNewerThanNoReportAndThanOneWithALowerSequence(): void {
    const report = new WorkReport([], 2);

    Assert.isTrue(report.isNewerThan(null));
    Assert.isTrue(report.isNewerThan(new WorkReport(["Indexing"], 1)));
    Assert.isFalse(report.isNewerThan(new WorkReport(["Indexing"], 2)));
    Assert.isFalse(report.isNewerThan(new WorkReport(["Indexing"], 3)));
  }

  @TestMethod
  public refusesABlankDescriptionOrAnInvalidSequenceAndNamesWhatIsInvalid(): void {
    Assert.throws(() => new WorkReport(["Indexing", " "]), ArgumentException);
    Assert.areEqual("sequence", Assert.throws(() => new WorkReport([], -1), ArgumentException).parameterName);
    Assert.throws(() => new WorkReport([], 1.5), ArgumentException);
    Assert.areEqual("$.descriptions", Assert.throws(() => WorkReport.fromJson({ sequence: 0 }), JsonException).path);
    Assert.areEqual("$.descriptions", Assert.throws(() => WorkReport.fromJson({ descriptions: [String.empty], sequence: 0 }), JsonException).path);
    Assert.areEqual("$.sequence", Assert.throws(() => WorkReport.fromJson({ descriptions: [] }), JsonException).path);
  }
}
