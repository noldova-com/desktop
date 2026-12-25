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
  @TestData("ENOSPC")
  @TestData("EDQUOT")
  public async saysHowMuchToFreeOnAFullDiskAndQuits(code: string): Promise<void> {
    this.process.profiles.freeBytes = 1_728_512;

    Assert.areEqual(`The disk is full. The drive with ${RefusedStartTests.profile} needs at least 102 MB free, and it has 1 MB now. Free up some space, then open Noldova Desktop Sample again.`,
      await this.readBoxAsync(ProfileHolder.None, code));
  }

  @TestMethod
  @TestData("EROFS", "The drive with {0} is read-only. Allow changes on the drive, then open Noldova Desktop Sample again.")
  @TestData("EACCES", "Noldova Desktop Sample has no permission to write in {0}. Allow it to write there, then open Noldova Desktop Sample again.")
  @TestData("EPERM", "Noldova Desktop Sample has no permission to write in {0}. Allow it to write there, then open Noldova Desktop Sample again.")
  @TestData("EIO", "Noldova Desktop Sample couldn't write in {0}. Make the folder writable, then open Noldova Desktop Sample again. The system's reason: Error: EIO")
  public async namesTheReasonAndTheFolderWhenTheProfileTakesNoWrite(code: string, text: string): Promise<void> {
    Assert.areEqual(text.replace("{0}", RefusedStartTests.profile), await this.readBoxAsync(ProfileHolder.None, code));
  }

  @TestMethod
  @TestData(ProfileHolder.None)
  @TestData(ProfileHolder.Unknown)
  public async saysThatItCannotTellWhetherItIsOpenWhenTheProfileTakesAWrite(holder: ProfileHolder): Promise<void> {
    Assert.areEqual(
      `It couldn't be told whether Noldova Desktop Sample is already open with ${RefusedStartTests.profile}. Quit any open Noldova Desktop Sample, then open it again.`,
      await this.readBoxAsync(holder, null));
  }

  @TestMethod
  public async neverOpensTheProfileWithoutItsLock(): Promise<void> {
    await this.readBoxAsync(ProfileHolder.None, "ENOSPC");

    const standIn = join(this.process.temporaryFolder, "noldova-desktop-1000-profile");
    const calls = this.electron.app.calls;
    Assert.isTrue(calls.indexOf(`setPath userData ${standIn}`) === calls.indexOf("requestSingleInstanceLock") + 1, calls.join());
    Assert.areEqual("exit 1", calls.at(-1));
    Assert.areEqual(`remove ${standIn}`, this.process.profiles.calls.at(-1));
    Assert.areEqual(0, this.electron.windows.length);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(this.process, "Electron refused the single-instance lock and no other main process answers, so this one shows why and quits: The disk is full.").length);
  }

  @TestMethod
  public async quitsWithoutAWordOrAWriteWhenAnotherInstanceAnswers(): Promise<void> {
    await MainProcessStartFixture.startAsync(this.electron, this.process);
    await this.electron.app.becomeReadyAsync();
    await setImmediate();

    Assert.areEqual("quit", this.electron.app.calls.at(-1));
    Assert.areEqual(0, this.electron.dialog.boxes.length);
    Assert.areEqual(
      `find ${RefusedStartTests.profile},remove ${join(this.process.temporaryFolder, "noldova-desktop-1000-profile")}`,
      this.process.profiles.calls.join());
  }

  private static get profile(): string {
    return RefusedStartTests.PROFILE;
  }

  private async readBoxAsync(holder: ProfileHolder, code: string | null): Promise<string> {
    this.process.profiles.holder = holder;
    this.process.profiles.writeFailure = Object.isNull(code) ? null : Object.assign(new Error(code), { code });
    this.electron.dialog.answers.push(0);
    const started = MainProcessStartFixture.startAsync(this.electron, this.process);
    await Condition.waitAsync(() => this.process.errors.includes("so this one shows why and quits"));
    Assert.areEqual(0, this.electron.dialog.boxes.length);
    await started;
    await this.electron.app.becomeReadyAsync();
    await Condition.waitAsync(() => this.electron.app.calls.at(-1) === "exit 1");

    const box = this.electron.dialog.boxes[0];
    Assert.areEqual("null error Noldova Desktop Sample could not start [\"Quit\"]", `${box?.windowId} ${box?.options.type} ${box?.options.message} ${JSON.stringify(box?.options.buttons)}`);
    return String(box?.options.detail);
  }
}
