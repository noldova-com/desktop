/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { Event, ShellEvents, TrashCommand } from "@noldova/desktop.protocol";

import { Condition } from "../fixtures/condition.fixture.js";
import { FakeDeviceIdentity } from "../fixtures/fake-device-identity.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import { FakeRuntimeConnection } from "../fixtures/fake-runtime-connection.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { WindowsDiskFixture } from "../fixtures/windows-disk.fixture.js";

@TestClass
export class RecycleBinTests {
  private static readonly POLICIES: string = "Software\\Microsoft\\Windows\\CurrentVersion\\Policies\\Explorer";
  private static readonly NOT_KEPT: string = "An item was not moved to the trash: its drive's Recycle Bin may not keep it, so Windows would delete it";

  @TestMethod
  @TestData(90 * WindowsDiskFixture.MEBIBYTE, true, true)
  @TestData(90 * WindowsDiskFixture.MEBIBYTE + 1, true, false)
  @TestData(100 * WindowsDiskFixture.MEBIBYTE + 1, false, true)
  public async movesAFileOnlyWhenItLeavesATenthOfTheBinFreeAndLeavesAFoldersSizeToTheSystem(size: number, isFile: boolean, isMoved: boolean): Promise<void> {
    const disk = new WindowsDiskFixture();
    disk.size = size;
    disk.isFile = isFile;

    await RecycleBinTests.assertAsync(disk, isMoved);
    Assert.isFalse(disk.programs.some(t => t.includes("powershell")));
  }

  @TestMethod
  @TestData(47_185_920, "Fixed", true)
  @TestData(47_185_921, "Fixed", false)
  @TestData(1, "Removable", false)
  public async takesFivePercentOfAFixedDriveWhoseBinHasNoSettingYet(size: number, driveKind: string, isMoved: boolean): Promise<void> {
    const volumes = WindowsDiskFixture.settingsOfVolume("{22222222-0000-0000-0000-100000000000}", ["MaxCapacity    REG_DWORD    0xffff", "NukeOnDelete    REG_DWORD    0x0"]);
    for (const settings of [volumes, null]) {
      const disk = new WindowsDiskFixture();
      disk.settings = settings;
      disk.size = size;
      disk.driveKind = driveKind;

      await RecycleBinTests.assertAsync(disk, isMoved);
      Assert.isTrue(disk.programs.some(t => t.endsWith("-NoProfile -NonInteractive -Command [IO.DriveInfo]::new('C:\\').DriveType")));
    }
  }

  @TestMethod
  @TestData("MaxCapacity    REG_DWORD    0x64")
  @TestData("NukeOnDelete    REG_DWORD    0x0")
  @TestData("MaxCapacity    REG_DWORD    0x64", "NukeOnDelete    REG_DWORD    0x1")
  public async refusesAnItemWhenTheBinsSettingIsIncompleteOrDeletesAtOnce(...values: readonly string[]): Promise<void> {
    for (const isFile of [true, false]) {
      const disk = new WindowsDiskFixture();
      disk.settings = WindowsDiskFixture.settingsOf(values);
      disk.isFile = isFile;

      await RecycleBinTests.assertAsync(disk, false);
    }
  }

  @TestMethod
  @TestData("HKCU", "RecycleBinSize", false)
  @TestData("HKLM", "RecycleBinSize", false)
  @TestData("HKCU", "NoRecycleFiles", false)
  @TestData("HKLM", "NoRecycleFiles", false)
  @TestData("HKLM", "NoDriveTypeAutoRun", true)
  public async refusesAnItemWhenAPolicyRulesTheBin(root: string, policy: string, isMoved: boolean): Promise<void> {
    const disk = new WindowsDiskFixture();
    disk.policies = [`${root}\\${RecycleBinTests.POLICIES}\r\n    ${policy}    REG_DWORD    0x1\r\n`];

    await RecycleBinTests.assertAsync(disk, isMoved);
  }

  @TestMethod
  public async refusesAnItemOnAnotherVolumeThanItsDriveAndADriveWithoutAVolume(): Promise<void> {
    const mounted = new WindowsDiskFixture();
    mounted.itemVolume = 2;
    const nameless = new WindowsDiskFixture();
    nameless.volumeAnswer = String.empty;

    await RecycleBinTests.assertAsync(mounted, false);
    await RecycleBinTests.assertAsync(nameless, false);
  }

  @TestMethod
  public async refusesAFileThatGrowsWhileTheBinsSettingIsRead(): Promise<void> {
    const disk = new WindowsDiskFixture();
    disk.sizeOnceRead = 200 * WindowsDiskFixture.MEBIBYTE;

    await RecycleBinTests.assertAsync(disk, false);
  }

  @TestMethod
  @TestData("mountvol.exe")
  @TestData("reg.exe")
  @TestData("powershell.exe")
  public async refusesAnItemWhenAProgramGivesNoAnswer(program: string): Promise<void> {
    const disk = new WindowsDiskFixture();
    disk.settings = null;
    disk.failingProgram = program;

    await RecycleBinTests.assertAsync(disk, false, "An item was not moved to the trash: the system gave no error code");
  }

  @TestMethod
  public async runsTheSystemsOwnPrograms(): Promise<void> {
    const usual = new WindowsDiskFixture();
    const moved = new WindowsDiskFixture();

    await RecycleBinTests.assertAsync(usual, true);
    await RecycleBinTests.assertAsync(moved, true, RecycleBinTests.NOT_KEPT, { SystemRoot: "D:\\System" });

    Assert.isTrue(usual.programs.includes("C:\\Windows\\System32\\mountvol.exe C:\\ /L"));
    Assert.areEqual(4, moved.programs.filter(t => t.startsWith("D:\\System\\System32\\")).length);
  }

  private static async assertAsync(disk: WindowsDiskFixture, isMoved: boolean, refusal: string = RecycleBinTests.NOT_KEPT, env: NodeJS.ProcessEnv = {}): Promise<void> {
    const platform = "win32";
    const connection = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(connection);
    const environment = new FakeMainProcessEnvironment(platform, [], env);
    environment.diskFiles = disk;
    environment.programs.answers = (file, programArguments) => disk.answer(file, programArguments);
    const electron = await MainProcessStartFixture.startReadyAsync(platform, launcher, new FakeElectron(), new FakeDeviceIdentity(), environment);

    launcher.listener?.onEvent(new Event(ShellEvents.trashCommand, new TrashCommand(1, WindowsDiskFixture.FOLDER, WindowsDiskFixture.ITEM).toJson()));
    await Condition.waitAsync(() => connection.calls.includes("desktop.trashAnswered"));

    const answer = JsonReader.fromValue(connection.payloads[connection.calls.indexOf("desktop.trashAnswered")]).toJson();
    Assert.areEqual(JSON.stringify(isMoved ? { call: 1 } : { call: 1, failure: "Refused" }), JSON.stringify(answer));
    Assert.areEqual(isMoved ? "C:\\data\\draft.txt" : String.empty, electron.shell.trashed.join("\n"));
    Assert.areEqual(isMoved ? String.empty : refusal, MainProcessStartFixture.readErrors(environment, "An item was not moved to the trash: ").join("\n"));
  }
}
