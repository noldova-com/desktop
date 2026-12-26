/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawnSync } from "node:child_process";
import { rm, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { Resources } from "../../../src/resources.js";
import { ProcessPresence } from "../../../src/services/installation/process-presence.js";
import { LauncherWatch } from "../../../src/services/lifetime/launcher-watch.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { LauncherWatchOutcomeFixture } from "../../fixtures/launcher-watch-outcome.fixture.js";
import { ProcessTableFixture } from "../../fixtures/process-table.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";
import { WindowsProcessApiFixture } from "../../fixtures/windows-process-api.fixture.js";

@TestClass
export class LauncherWatchTests {
  private static readonly INTERVAL: number = 1;
  private static readonly PAST_TEST_LIMIT: number = 3_600_000;
  private static readonly STARTED: string = `${process.pid} 1 ${process.pid} 10:00`;
  private static readonly STARTED_LATER: string = `${process.pid} 1 ${process.pid} 01:00`;

  @TestMethod
  public async tellsOnceThatTheRecordedProcessHasEnded(): Promise<void> {
    const exited = spawnSync(process.execPath, ["-e", String.empty]).pid;

    const outcome = await LauncherWatchTests.checkOnceAsync(String(exited), ProcessPresence.create(process.platform));

    Assert.areEqual("1|", outcome.toString());
  }

  @TestMethod
  public async looksAgainWhileTheProcessRunsAndTellsWhenItHasEnded(): Promise<void> {
    const { STARTED } = LauncherWatchTests;
    const table = new ProcessTableFixture([STARTED, STARTED, String.empty], () => 0);

    await LauncherWatchTests.untilGoneAsync(table);

    Assert.areEqual(3, table.reads);
  }

  @TestMethod
  public async takesAProcessThatStartedLaterUnderTheSameIdForAnother(): Promise<void> {
    const { STARTED, STARTED_LATER } = LauncherWatchTests;
    const table = new ProcessTableFixture([STARTED, STARTED_LATER, STARTED_LATER], () => 0);

    await LauncherWatchTests.untilGoneAsync(table);

    Assert.areEqual(2, table.reads);
  }

  @TestMethod
  public async looksAgainForARunningProcessTheTableDoesNotListYet(): Promise<void> {
    const table = new ProcessTableFixture([String.empty, LauncherWatchTests.STARTED, String.empty], () => 0);

    await LauncherWatchTests.untilGoneAsync(table);

    Assert.areEqual(3, table.reads);
  }

  @TestMethod
  public async asksNoProcessWithoutARecordThatNamesOne(): Promise<void> {
    const table = new ProcessTableFixture([]);

    const missing = await LauncherWatchTests.checkOnceAsync(null, LauncherWatchTests.presenceOf(table));
    const empty = await LauncherWatchTests.checkOnceAsync(String.empty, LauncherWatchTests.presenceOf(table));

    Assert.areEqual("0||0||0", `${missing.toString()}|${empty.toString()}|${table.reads}`);
  }

  @TestMethod
  public async looksAgainAfterFailuresWithALookThatWorksBetweenThem(): Promise<void> {
    const failures = Array.from({ length: Resources.launcherFailureLimit - 1 }, () => new Error("no process list"));
    const table = new ProcessTableFixture([...failures, LauncherWatchTests.STARTED, ...failures, String.empty], () => 0);

    await LauncherWatchTests.untilGoneAsync(table);

    Assert.areEqual(2 * Resources.launcherFailureLimit, table.reads);
  }

  @TestMethod
  public async saysWhyItCannotTellAndStopsLookingAfterTooManyFailuresInARow(): Promise<void> {
    const failures = Array.from({ length: Resources.launcherFailureLimit }, () => new Error("no process list"));
    const table = new ProcessTableFixture(failures);

    const outcome = await LauncherWatchTests.untilToldAsync(table);

    Assert.areEqual(`0|${Resources.launcherFailureLimit}`, `${outcome.gone}|${table.reads}`);
    Assert.areEqual("The runtime can't tell whether the process that started it still runs, so it doesn't stop for that process's end: Error: no process list", outcome.diagnostics);
  }

  @TestMethod
  public async looksOnAfterAClientConnectedWhileTheRecordIsThere(): Promise<void> {
    const { STARTED } = LauncherWatchTests;
    const table = new ProcessTableFixture([STARTED, STARTED, String.empty], () => 0);

    await LauncherWatchTests.untilGoneAsync(table, t => t.reach());

    Assert.areEqual(3, table.reads);
  }

  @TestMethod
  public async looksNoMoreOnceAClientConnectedAndTheRecordIsGone(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync("nol-launcher-");
    const record = path.join(folder.path, "record");
    await writeFile(record, String(process.pid));
    const table = new ProcessTableFixture([LauncherWatchTests.STARTED], () => 0);
    let gone = 0;
    using watch = new LauncherWatch(record, LauncherWatchTests.presenceOf(table), LauncherWatchTests.PAST_TEST_LIMIT, () => gone++, new TextOutputFixture());
    await watch.checkAsync();

    watch.reach();
    await rm(record);
    await watch.checkAsync();

    Assert.areEqual("0|1", `${gone}|${table.reads}`);
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async forgetsALauncherThatConnectedRemovedItsRecordAndEndedWhileItLooked(isLaterLook: boolean): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync("nol-launcher-");
    const record = path.join(folder.path, "record");
    const listed = Promise.withResolvers<string>();
    const exited = spawnSync(process.execPath, ["-e", String.empty]).pid;
    await writeFile(record, String(isLaterLook ? process.pid : exited));
    const table = new ProcessTableFixture([...isLaterLook ? [LauncherWatchTests.STARTED] : [], () => listed.promise], () => 0);
    let gone = 0;
    using watch = new LauncherWatch(record, LauncherWatchTests.presenceOf(table), LauncherWatchTests.PAST_TEST_LIMIT, () => gone++, new TextOutputFixture());
    if (isLaterLook)
      await watch.checkAsync();

    const looking = watch.checkAsync();
    await WaitFixture.reachAsync("the look for the process", () => table.reads === (isLaterLook ? 2 : 1));
    watch.reach();
    await rm(record);
    listed.resolve(String.empty);
    await looking;

    Assert.areEqual(0, gone);
  }

  @TestMethod
  public async looksOnWithoutTheRecordWhileNoClientHasConnected(): Promise<void> {
    const { STARTED } = LauncherWatchTests;
    const table = new ProcessTableFixture([STARTED, STARTED, String.empty], () => 0);

    await LauncherWatchTests.untilGoneAsync(table, (_watch, t) => rm(t));

    Assert.areEqual(3, table.reads);
  }

  @TestMethod
  public async tellsNothingOnceItIsDisposed(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync("nol-launcher-");
    const record = path.join(folder.path, "record");
    await writeFile(record, String(spawnSync(process.execPath, ["-e", String.empty]).pid));
    const table = new ProcessTableFixture([]);
    let gone = 0;
    const watch = new LauncherWatch(record, LauncherWatchTests.presenceOf(table), LauncherWatchTests.INTERVAL, () => gone++, new TextOutputFixture());

    const checking = watch.checkAsync();
    watch[Symbol.dispose]();
    await checking;
    await watch.checkAsync();

    Assert.areEqual("0|1", `${gone}|${table.reads}`);
  }

  private static presenceOf(table: ProcessTableFixture): ProcessPresence {
    return new ProcessPresence("linux", table, new WindowsProcessApiFixture());
  }

  private static async checkOnceAsync(text: string | null, presence: ProcessPresence): Promise<LauncherWatchOutcomeFixture> {
    await using folder = await TemporaryFolderFixture.createAsync("nol-launcher-");
    const record = path.join(folder.path, "record");
    if (!Object.isNull(text))
      await writeFile(record, text);
    const diagnostics = new TextOutputFixture();
    let gone = 0;
    using watch = new LauncherWatch(record, presence, LauncherWatchTests.PAST_TEST_LIMIT, () => gone++, diagnostics);

    await watch.checkAsync();

    return new LauncherWatchOutcomeFixture(gone, diagnostics.text);
  }

  private static async untilGoneAsync(table: ProcessTableFixture, onLooked?: (watch: LauncherWatch, record: string) => void | Promise<void>): Promise<void> {
    const outcome = await LauncherWatchTests.untilToldAsync(table, onLooked);

    Assert.areEqual("1|", outcome.toString());
  }

  private static async untilToldAsync(table: ProcessTableFixture, onLooked?: (watch: LauncherWatch, record: string) => void | Promise<void>):
    Promise<LauncherWatchOutcomeFixture> {
    await using folder = await TemporaryFolderFixture.createAsync("nol-launcher-");
    const record = path.join(folder.path, "record");
    await writeFile(record, String(process.pid));
    const diagnostics = new TextOutputFixture();
    let gone = 0;
    using watch = new LauncherWatch(record, LauncherWatchTests.presenceOf(table), LauncherWatchTests.INTERVAL, () => gone++, diagnostics);

    await watch.checkAsync();
    Assert.areEqual(0, gone);
    await onLooked?.(watch, record);

    await WaitFixture.reachAsync("the launcher's end", () => gone > 0 || diagnostics.text.length > 0);
    return new LauncherWatchOutcomeFixture(gone, diagnostics.text);
  }
}
