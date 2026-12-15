/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, open, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { StartProgress } from "@noldova/desktop.runtime";

import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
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
    Assert.isTrue(String(lines[1]).startsWith(`The runtime could not write its start progress to ${unremovable}, so a launcher waits only its usual limit: `), output.text);
    Assert.areEqual(3, lines.length);
    const left = await readdir(folder.path, { recursive: true });
    Assert.isTrue(left.some(t => path.basename(t) === "inside.txt"), left.join(", "));
  }

  @TestMethod
  public async isThereOrMissingForALauncherThatOpensItsFileWhileItGoes(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "start-progress.txt");
    const output = new TextOutputFixture();
    const ending = new AbortController();
    const reading = StartProgressTests.openUntilAsync(file, ending.signal);

    for (let round = 0; round < 500; round++) {
      const progress = new StartProgress(file, output, 0);
      progress.report();
      await progress.endAsync();
    }
    ending.abort();
    const failures = await reading;

    Assert.areEqual(String.empty, [...failures].filter(t => !t.startsWith("Error: ENOENT")).join("\n"));
    Assert.areEqual(String.empty, output.text);
    Assert.areEqual(0, (await readdir(folder.path)).length);
  }

  private static async openUntilAsync(file: string, signal: AbortSignal): Promise<ReadonlySet<string>> {
    const failures = new Set<string>();
    while (!signal.aborted)
      try {
        const handle = await open(file, "r");
        await handle.close();
      }
      catch (error) {
        failures.add(String(error));
      }
    return failures;
  }
}
