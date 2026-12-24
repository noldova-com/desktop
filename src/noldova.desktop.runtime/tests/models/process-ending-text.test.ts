/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { ProcessEnding } from "../../src/models/process-ending.js";
import { ProcessEndingText } from "../../src/models/process-ending-text.js";
import { ProcessRecord } from "../../src/models/process-record.js";

@TestClass
export class ProcessEndingTextTests {
  private static readonly RECORD: ProcessRecord = new ProcessRecord(1, "notes", 4_210, "node", "/bin/node", "boot", 1, 2, 3, 0);

  @TestMethod
  public listsNothingForACleanEndAndALineForEachThingThatWentWrong(): void {
    const clean = ProcessEndingText.list(new ProcessEnding(ProcessEndingTextTests.RECORD), "Forced.");
    const all = ProcessEndingText.list(new ProcessEnding(ProcessEndingTextTests.RECORD, [5, 6], [5, 6], [7], undefined, new Error("The jobs can't be read.")), "Forced.");

    Assert.areEqual(0, clean.length);
    Assert.areEqual(["Forced.", "Processes 5, 6 were still running after they were ended forcefully.", "It was no longer running, and nothing showed that processes 7 were what it started, so they were left running."].join("|"), all.slice(0, 3).join("|"));
    Assert.areEqual(4, all.length);
    Assert.isTrue(all[3]?.startsWith("Its jobs could not all be hung up after it ended: ") === true && all[3].includes("The jobs can't be read."), all[3]);
  }

  @TestMethod
  @TestData(true, false)
  @TestData(false, true)
  public tellsWhyItLeftWhatARunningProgramOfAnEarlierVersionStarted(isForced: boolean, isRemaining: boolean): void {
    const record = new ProcessRecord(1, "notes", 4_210, "node", "C:\\node.exe", "boot", 1, 2, 3, 0, null);

    const texts = ProcessEndingText.list(new ProcessEnding(record, isForced ? [4_210] : [], isRemaining ? [4_210] : [], [7, 8]), "Forced.");

    Assert.areEqual("The version that started it didn't record whether it ran in a terminal, so processes 7, 8, which it started, were left running.", texts[1]);
    Assert.areEqual(2, texts.length);
  }

  @TestMethod
  public listsOnlyTheFailureOfAnEndThatFailed(): void {
    const texts = ProcessEndingText.list(new ProcessEnding(ProcessEndingTextTests.RECORD, [5], [], [], new Error("The end failed.")), "Forced.");

    Assert.areEqual(1, texts.length);
    Assert.isTrue(texts[0]?.includes("The end failed.") === true, texts[0]);
  }
}
