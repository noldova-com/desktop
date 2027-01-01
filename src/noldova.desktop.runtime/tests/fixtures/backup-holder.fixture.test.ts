/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { EventEmitter } from "node:events";
import { PassThrough } from "node:stream";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { BackupHolderFixture } from "./backup-holder.fixture.js";

@TestClass
export class BackupHolderFixtureTests {
  @TestMethod
  @TestData("a refusal that arrives after the exit", "refused: busy\n", "refused: busy")
  @TestData("a refusal in two pieces", "refused:| busy\n", "refused: busy")
  @TestData("a last line without its end", "refused: bu", "refused: bu")
  @TestData("nothing", "", "exited with 3")
  public async tellsOnceTheProcessEndedWithWhatItSaid(_name: string, pieces: string, expected: string): Promise<void> {
    const child = new EventEmitter();
    const output = new PassThrough();
    const report = BackupHolderFixture.readReportAsync(child, output);

    child.emit("exit", 3);
    for (const piece of pieces.split("|").filter(t => !String.isNullOrEmpty(t)))
      output.write(piece);
    output.end();
    output.once("end", () => child.emit("close", 3));

    Assert.areEqual(expected, await report);
  }

  @TestMethod
  public async tellsAWholeLineWhileTheProcessStillRuns(): Promise<void> {
    const output = new PassThrough();
    const report = BackupHolderFixture.readReportAsync(new EventEmitter(), output);

    output.write("he");
    output.write("ld\n");

    Assert.areEqual(BackupHolderFixture.HELD, await report);
  }

  @TestMethod
  public async failsWhenTheProcessCannotStart(): Promise<void> {
    const child = new EventEmitter();
    const report = BackupHolderFixture.readReportAsync(child, new PassThrough());

    child.emit("error", new TypeError("No such program."));

    await Assert.throwsAsync(() => report, TypeError);
  }
}
