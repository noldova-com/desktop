/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { join } from "node:path";
import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { ProfileHolder } from "@noldova/desktop.electron";

import { Condition } from "../fixtures/condition.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";

@TestClass
export class RefusedStartTests {
  private static readonly PROFILE: string = join("/", "data", "main");
  private readonly electron: FakeElectron = new FakeElectron(false);
  private readonly process: FakeMainProcessEnvironment = new FakeMainProcessEnvironment("linux", ["/electron/electron", `--user-data-dir=${RefusedStartTests.PROFILE}`]);

  @TestMethod
  public async saysHowMuchToFreeOnAFullDiskAndQuits(): Promise<void> {
    this.process.profiles.freeBytes = 1_728_512;

    Assert.areEqual(`The disk is full. The drive with ${RefusedStartTests.profile} needs at least 102 MB free, and it has 1 MB now. Free up some space, then open Noldova Desktop Sample again.`,
      await this.readBoxAsync(ProfileHolder.None, "ENOSPC"));
  }

  @TestMethod
  @TestData("EDQUOT", "Your space on the drive with {0} is used up. Free up some space, then open Noldova Desktop Sample again.")
  @TestData("EROFS", "The drive with {0} is read-only. Allow changes on the drive, then open Noldova Desktop Sample again.")
  @TestData("EACCES", "Noldova Desktop Sample has no permission to write in {0}. Allow it to write there, then open Noldova Desktop Sample again.")
  @TestData("EPERM", "Noldova Desktop Sample has no permission to write in {0}. Allow it to write there, then open Noldova Desktop Sample again.")
  @TestData("EIO", "Noldova Desktop Sample couldn't write in {0}. Make the folder writable, then open Noldova Desktop Sample again. The system's reason: Error: EIO")
  public async namesTheReasonAndTheFolderWhenTheProfileTakesNoWrite(code: string, text: string): Promise<void> {
    Assert.areEqual(text.replace("{0}", RefusedStartTests.profile), await this.readBoxAsync(ProfileHolder.None, code));
  }

  @TestMethod
  @TestData(ProfileHolder.Unknown, "It couldn't be told whether Noldova Desktop Sample is already open with {0}. Quit any open Noldova Desktop Sample, then open it again.")
  @TestData(ProfileHolder.None, "The system didn't let Noldova Desktop Sample lock {0}, though no other Noldova Desktop Sample has it open. Open Noldova Desktop Sample again.")
  public async saysWhetherItCanTellThatItIsOpenWhenBothFoldersTakeAWrite(holder: ProfileHolder, text: string): Promise<void> {
    Assert.areEqual(text.replace("{0}", RefusedStartTests.profile), await this.readBoxAsync(holder, null));
  }

  @TestMethod
  @TestData("ENOSPC", "The disk is full. The drive with {0} needs at least 100 MB free, and it has 0 MB now. Free up some space, then open Noldova Desktop Sample again.")
  @TestData("ENOENT", "The folder {0} is missing. Create it, then open Noldova Desktop Sample again.")
  public async namesTheTemporaryFolderWhenItTakesNoWriteForTheLocksSocket(code: string, text: string): Promise<void> {
    Assert.areEqual(text.replace("{0}", this.electron.app.temporary), await this.readBoxAsync(ProfileHolder.None, code, this.electron.app.temporary));
  }

  @TestMethod
  public async leavesTheTemporaryFolderAloneOnWindowsWhereTheLockHasNoSocket(): Promise<void> {
    const process = new FakeMainProcessEnvironment("win32", ["electron.exe", `--user-data-dir=${RefusedStartTests.PROFILE}`]);

    await this.readBoxAsync(ProfileHolder.Unknown, "ENOENT", this.electron.app.temporary, process);

    Assert.areEqual(`write ${RefusedStartTests.PROFILE}`, process.profiles.calls.filter(t => t.startsWith("write ")).join());
  }

  @TestMethod
  public async neverOpensTheProfileWithoutItsLock(): Promise<void> {
    await this.readBoxAsync(ProfileHolder.None, "ENOSPC");

    const calls = this.electron.app.calls;
    const standIn = String(calls[calls.indexOf("requestSingleInstanceLock") + 1]).replace("setPath userData ", String.empty);
    Assert.isTrue(standIn.startsWith(this.process.temporaryFolder) && /noldova-desktop-1000-[\da-f-]{36}-profile$/u.test(standIn), calls.join());
    Assert.areEqual("exit 1", calls.at(-1));
    Assert.areEqual(`remove ${standIn}`, this.process.profiles.calls.at(-1));
    Assert.areEqual(0, this.electron.windows.length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(this.process, "Electron refused the single-instance lock and no other main process answers, so this one shows why and quits: The disk is full.").length);
  }

  @TestMethod
  public async exitsWithoutAWordOrAWriteWhenAnotherInstanceAnswers(): Promise<void> {
    await MainProcessStartFixture.startAsync(this.electron, this.process);
    await this.electron.app.becomeReadyAsync();
    await setImmediate();

    Assert.areEqual("exit 0", this.electron.app.calls.at(-1));
    Assert.areEqual(0, this.electron.dialog.boxes.length);
    const standIn = String(this.electron.app.calls.find(t => t.startsWith("setPath userData "))).replace("setPath userData ", String.empty);
    Assert.areEqual(`find ${RefusedStartTests.profile},remove ${standIn}`, this.process.profiles.calls.join());
  }

  private static get profile(): string {
    return RefusedStartTests.PROFILE;
  }

  private async readBoxAsync(holder: ProfileHolder, code: string | null, folder: string = RefusedStartTests.PROFILE, process: FakeMainProcessEnvironment = this.process): Promise<string> {
    process.profiles.holder = holder;
    if (!Object.isNull(code))
      process.profiles.writeFailures.set(folder, Object.assign(new Error(code), { code }));
    this.electron.dialog.answers.push(0);
    const started = MainProcessStartFixture.startAsync(this.electron, process);
    await Condition.waitAsync(() => process.errors.includes("so this one shows why and quits"));
    Assert.areEqual(0, this.electron.dialog.boxes.length);
    await started;
    await this.electron.app.becomeReadyAsync();
    await Condition.waitAsync(() => this.electron.app.calls.at(-1) === "exit 1");

    const box = this.electron.dialog.boxes[0];
    Assert.areEqual("null error Noldova Desktop Sample could not start [\"Quit\"]", `${box?.windowId} ${box?.options.type} ${box?.options.message} ${JSON.stringify(box?.options.buttons)}`);
    return String(box?.options.detail);
  }
}
