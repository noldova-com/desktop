/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import fs, { mkdir, open, readdir, readFile, writeFile } from "node:fs/promises";
import { syncBuiltinESMExports } from "node:module";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { StartProgress } from "@noldova/desktop.runtime";

import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { FileOpenerFixture } from "../../fixtures/file-opener.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class StartProgressTests {
  @TestMethod
  public async writesItsProcessIdAndCountNoMoreOftenThanItsInterval(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const seldom = new StartProgress(path.join(folder.path, "seldom.txt"), new TextOutputFixture(), 60_000);
    const often = new StartProgress(path.join(folder.path, "often.txt"), new TextOutputFixture(), 0);

    for (let step = 0; step < 3; step++) {
      seldom.report();
      often.report();
    }

    Assert.areEqual(`${process.pid} 1`, await readFile(path.join(folder.path, "seldom.txt"), "utf8"));
    Assert.areEqual(`${process.pid} 3`, await readFile(path.join(folder.path, "often.txt"), "utf8"));
  }

  @TestMethod
  public async writesEachNewOperationEvenInsideTheReportingInterval(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "start-progress.txt");
    const progress = new StartProgress(file, new TextOutputFixture(), 60_000);
    progress.report("copy");
    progress.report("copy");
    Assert.areEqual(`${process.pid} 1 copy`, await readFile(file, "utf8"));
    progress.report("verify");
    Assert.areEqual(`${process.pid} 3 verify`, await readFile(file, "utf8"));
    progress.reportUnmeasured("migrate");
    Assert.areEqual(`${process.pid} 4 900000 migrate`, await readFile(file, "utf8"));
    progress.report();
    Assert.areEqual(`${process.pid} 5`, await readFile(file, "utf8"));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async goesOnReportingWhileWorkRunsThatCountsNoSteps(fails: boolean): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const progress = new StartProgress(path.join(folder.path, "start-progress.txt"), new TextOutputFixture(), 1);
    const reported: string[] = [];
    const ended = Promise.withResolvers<void>();
    const report = progress.report.bind(progress);
    mock.method(progress, "report", (activity?: string): void => {
      report(activity);
      reported.push(String(activity));
      if (reported.length !== 4)
        return;
      if (fails)
        ended.reject(new Error("The check failed."));
      else
        ended.resolve();
    });

    const running = progress.reportWhileAsync("restore", () => ended.promise);
    const failure = await running.then(() => null, (error: unknown) => String(error));

    Assert.areEqual(fails ? "Error: The check failed." : null, failure);
    Assert.areEqual("restore,restore,restore,restore,undefined", reported.join());
  }

  @TestMethod
  public async announcesAStepItCannotMeasureAndItsEndAtOnce(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "start-progress.txt");
    const progress = new StartProgress(file, new TextOutputFixture(), 60_000);

    progress.report();
    progress.reportUnmeasured();
    const announced = await readFile(file, "utf8");
    progress.report();
    const ended = await readFile(file, "utf8");
    progress.report();

    Assert.areEqual(`${process.pid} 2 900000`, announced);
    Assert.areEqual(`${process.pid} 3`, ended);
    Assert.areEqual(`${process.pid} 3`, await readFile(file, "utf8"));
  }

  @TestMethod
  public async removesTheFileAnEarlierStartLeftAndStillReports(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "start-progress.txt");
    await writeFile(file, "1 1 900000");
    const progress = new StartProgress(file, new TextOutputFixture(), 60_000);

    await progress.clearAsync();
    const isLeft = existsSync(file);
    progress.report();

    Assert.isFalse(isLeft);
    Assert.areEqual(`${process.pid} 1`, await readFile(file, "utf8"));
  }

  @TestMethod
  public async clearsOnlyVerificationPermitsFromInterruptedStarts(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "start-progress.txt");
    const id = "c3994db9-7889-4859-b422-6dd2c2e32025";
    const stale = [`${file}.${id}`, `${file}.${id}.quit`];
    const kept = [`${file}.notes`, `${file}.${id}.other`, path.join(folder.path, `other.${id}`)];
    for (const name of [...stale, ...kept])
      await writeFile(name, String.empty);
    await new StartProgress(file).clearAsync();
    Assert.isTrue(stale.every(t => !existsSync(t)));
    Assert.isTrue(kept.every(t => existsSync(t)));
  }

  @TestMethod
  public async saysSoWhenItCannotRemoveAPermitAndRemovesTheOthers(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "start-progress.txt");
    const unremovable = `${file}.c3994db9-7889-4859-b422-6dd2c2e32025`;
    const removable = `${file}.d3994db9-7889-4859-b422-6dd2c2e32025`;
    await mkdir(unremovable);
    await writeFile(path.join(unremovable, "inside.txt"), "kept");
    await writeFile(removable, String.empty);
    const output = new TextOutputFixture();

    await new StartProgress(file, output).clearAsync();

    Assert.isTrue(output.text.startsWith(`The runtime could not write its start progress to ${unremovable}, so a launcher waits only its usual limit: `), output.text);
    Assert.areEqual(2, output.text.split("\n").length);
    Assert.isTrue(existsSync(path.join(unremovable, "inside.txt")));
    Assert.isFalse(existsSync(removable));
  }

  @TestMethod
  public async reportsAnUnreadablePermitDirectoryAndContinues(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "missing", "start-progress.txt");
    const output = new TextOutputFixture();
    await new StartProgress(file, output).clearAsync();
    Assert.isTrue(output.text.includes(file), output.text);
  }

  @TestMethod
  public async removesItsFileOnceEndedAndThenReportsNothing(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "start-progress.txt");
    const output = new TextOutputFixture();
    const progress = new StartProgress(file, output, 0);
    progress.report();

    await progress.endAsync();
    progress.report();
    progress.reportUnmeasured();
    await progress.endAsync();

    Assert.areEqual(file, progress.file);
    Assert.isFalse(existsSync(file));
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async reportsNowhereWithoutAFile(): Promise<void> {
    await StartProgress.none.clearAsync();
    StartProgress.none.report();
    StartProgress.none.reportUnmeasured();
    await StartProgress.none.endAsync();

    Assert.isNull(StartProgress.none.file);
  }

  @TestMethod
  public async saysSoWhenItCannotWriteOrRemoveItsFileWithoutFailing(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const unwritable = path.join(folder.path, "missing", "start-progress.txt");
    const unremovable = path.join(folder.path, "folder");
    await mkdir(unremovable);
    await writeFile(path.join(unremovable, "inside.txt"), "kept");
    const output = new TextOutputFixture();

    new StartProgress(unwritable, output, 0).report();
    await new StartProgress(unremovable, output, 0).endAsync();

    const lines = output.text.split("\n");
    Assert.isTrue(String(lines[0]).startsWith(`The runtime could not write its start progress to ${unwritable}, so a launcher waits only its usual limit: Error: ENOENT`), output.text);
    Assert.isTrue(String(lines[1]).startsWith(`The runtime could not write its start progress to ${unremovable}, so a launcher waits only its usual limit: a folder stands in its place.`), output.text);
    Assert.areEqual(3, lines.length);
    Assert.areEqual("kept", await readFile(path.join(unremovable, "inside.txt"), "utf8"));
    Assert.areEqual(1, (await readdir(folder.path)).length);
  }

  @TestMethod
  public async saysSoAndLeavesItsFileWhenItCannotRenameIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "start-progress.txt");
    const output = new TextOutputFixture();
    const progress = new StartProgress(file, output, 0);
    progress.report();
    const rename = mock.method(fs, "rename", () => Promise.reject(Object.assign(new Error("EIO: failed by the test"), { code: "EIO" })));
    syncBuiltinESMExports();

    try {
      await progress.endAsync();
    }
    finally {
      rename.mock.restore();
      syncBuiltinESMExports();
    }

    Assert.areEqual(`The runtime could not write its start progress to ${file}, so a launcher waits only its usual limit: Error: EIO: failed by the test\n`, output.text);
    Assert.areEqual("start-progress.txt", (await readdir(folder.path)).join(","));
  }

  @TestMethod
  public async isMissingAtOnceForALauncherThatStillHoldsItOpenAndFreeForTheNextStart(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "start-progress.txt");
    const output = new TextOutputFixture();
    const ending = new StartProgress(file, output, 0);
    ending.report("copy");
    const held = await open(file, "r");
    try {
      await ending.endAsync();

      const refusal = await Assert.throwsAsync(() => readFile(file, "utf8"), Error);
      const next = new StartProgress(file, output, 0);
      next.report();
      next.report("verify");

      Assert.isTrue(refusal.message.startsWith("ENOENT"), refusal.message);
      Assert.areEqual(`${process.pid} 1 copy`, await held.readFile("utf8"));
      Assert.areEqual(`${process.pid} 2 verify`, await readFile(file, "utf8"));
    }
    finally {
      await held.close();
    }
    Assert.areEqual(String.empty, output.text);
  }

  @TestMethod
  public async isThereOrMissingForALauncherThatOpensItsFileWhileItGoes(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "start-progress.txt");
    const output = new TextOutputFixture();
    const first = new StartProgress(file, output, 0);
    first.report();
    Assert.isTrue(existsSync(file), output.text);
    await first.endAsync();
    await using launcher = new FileOpenerFixture(file);

    for (let round = 0; round < 500; round++) {
      const progress = new StartProgress(file, output, 0);
      progress.report();
      await progress.endAsync();
    }
    await launcher.stopAsync();

    Assert.areEqual(String.empty, launcher.refusals.filter(t => !t.startsWith("Error: ENOENT")).join("\n"));
    Assert.areEqual(String.empty, output.text);
    Assert.areEqual(0, (await readdir(folder.path)).length);
  }
}
