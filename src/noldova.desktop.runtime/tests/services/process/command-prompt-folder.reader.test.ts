/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createRequire } from "node:module";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { AddonUnexpectedValueException } from "@noldova/desktop.runtime";

import type { IWindowsFolderAddon } from "../../../src/interfaces/i-windows-folder-addon.js";
import { NativeAddon } from "../../../src/services/native/native-addon.js";
import { CommandPromptFolderReader } from "../../../src/services/process/command-prompt-folder.reader.js";
import { AddonModuleFixture } from "../../fixtures/addon-module.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { WindowsProcessApiFixture } from "../../fixtures/windows-process-api.fixture.js";

@TestClass
export class CommandPromptFolderReaderTests {
  private static readonly STARTED: number = 1_800_000_000_000;
  private static readonly ENVIRONMENT: NodeJS.ProcessEnv = { SystemRoot: "C:\\Windows" };
  private static readonly CMD: string = "C:\\WINDOWS\\system32\\cmd.exe";
  private static readonly CMD_32: string = "C:\\Windows\\SysWOW64\\cmd.exe";
  private static readonly NOTEPAD: string = "C:\\Windows\\System32\\notepad.exe";

  private static row(processId: number, parentId: number, later: number, program: string | null, folder: string | null = null, fields: Readonly<Record<string, boolean | string>> = {}): string {
    const created = String(WindowsProcessApiFixture.toFileTime(CommandPromptFolderReaderTests.STARTED + later));
    return `[${processId}, ${JSON.stringify({ parentId, created, program, folder, ...fields })}]`;
  }

  private static addon(rows: readonly string[]): string {
    return `(() => {
      const processes = new Map([${rows.join(",")}]);
      const of = handle => processes.get(Number(handle));
      const opened = [];
      const open = [];
      return {
        opened,
        open,
        listProcessTimes: () => [...processes].map(([id, t]) => [id, t.parentId, BigInt(t.listed ?? t.created)]),
        openProcess: (id, access) => {
          opened.push(id);
          if (!processes.has(id) || of(id).isDenied || access !== 0x100410)
            return 5;
          open.push(id);
          return BigInt(id);
        },
        readCreationTime: handle => of(handle).isUntimed ? null : BigInt(of(handle).created),
        readImagePath: handle => of(handle).program,
        hasExited: handle => of(handle).isExited === true,
        readCurrentFolder: handle => of(handle).folder,
        closeHandle: handle => void open.splice(open.indexOf(Number(handle)), 1)
      };
    })()`;
  }

  private static async readAsync(rows: readonly string[], environment: NodeJS.ProcessEnv = CommandPromptFolderReaderTests.ENVIRONMENT): Promise<string> {
    await using fake = await AddonModuleFixture.createAsync(CommandPromptFolderReaderTests.addon(rows));
    const folder = await new CommandPromptFolderReader("win32", fake.file, environment).readAsync(10, new Date(CommandPromptFolderReaderTests.STARTED));
    const { opened, open } = createRequire(import.meta.url)(fake.file);
    return `${folder} opened ${opened.join(",")} left ${open.length}`;
  }

  @TestMethod
  public async readsTheFolderOfAShellWithoutAChildAndOpensNoOtherProcess(): Promise<void> {
    const other = CommandPromptFolderReaderTests.row(99, 4, 5, CommandPromptFolderReaderTests.CMD, "D:\\other\\");

    Assert.areEqual("C:\\work opened 10 left 0", await CommandPromptFolderReaderTests.readAsync(
      [other, CommandPromptFolderReaderTests.row(10, 4, 0, CommandPromptFolderReaderTests.CMD, "C:\\work\\")]));
    Assert.areEqual("C:\\ opened 10 left 0", await CommandPromptFolderReaderTests.readAsync(
      [other, CommandPromptFolderReaderTests.row(10, 4, 0, CommandPromptFolderReaderTests.CMD_32, "C:\\")]));
    Assert.areEqual("C:\\work opened 10 left 0", await CommandPromptFolderReaderTests.readAsync(
      [other, CommandPromptFolderReaderTests.row(10, 4, 0, CommandPromptFolderReaderTests.CMD, "C:\\work")]));
  }

  @TestMethod
  public async followsAnOnlyChildThatIsACommandPromptAndPassesOverOnesThatEndedOrStartedBeforeTheirParent(): Promise<void> {
    Assert.areEqual("D:\\inner opened 10,11,12,14 left 0", await CommandPromptFolderReaderTests.readAsync([
      CommandPromptFolderReaderTests.row(10, 4, 0, CommandPromptFolderReaderTests.CMD, "C:\\work\\"),
      CommandPromptFolderReaderTests.row(11, 10, 5, CommandPromptFolderReaderTests.CMD_32, "C:\\middle\\"),
      CommandPromptFolderReaderTests.row(12, 11, 9, CommandPromptFolderReaderTests.CMD, "D:\\inner\\"),
      CommandPromptFolderReaderTests.row(13, 10, -5, CommandPromptFolderReaderTests.NOTEPAD),
      CommandPromptFolderReaderTests.row(14, 12, 12, CommandPromptFolderReaderTests.NOTEPAD, null, { isExited: true })
    ]));
  }

  @TestMethod
  public async passesOverAnEarlierProcessItCannotOpenWhoseEndedParentHadTheShellsId(): Promise<void> {
    Assert.areEqual("C:\\work opened 10 left 0", await CommandPromptFolderReaderTests.readAsync([
      CommandPromptFolderReaderTests.row(10, 4, 0, CommandPromptFolderReaderTests.CMD, "C:\\work\\"),
      CommandPromptFolderReaderTests.row(11, 10, -5, null, null, { isDenied: true })
    ]));
  }

  @TestMethod
  public async answersNullForAChildWhoseIdAnotherProcessTookSinceTheListing(): Promise<void> {
    const listed = String(WindowsProcessApiFixture.toFileTime(CommandPromptFolderReaderTests.STARTED + 5));

    Assert.areEqual("null opened 10,11 left 0", await CommandPromptFolderReaderTests.readAsync([
      CommandPromptFolderReaderTests.row(10, 4, 0, CommandPromptFolderReaderTests.CMD, "C:\\work\\"),
      CommandPromptFolderReaderTests.row(11, 10, 9, CommandPromptFolderReaderTests.CMD, "C:\\other\\", { listed })
    ]));
  }

  @TestMethod
  public async answersNullWhileAnyOtherChildRunsOrTwoDo(): Promise<void> {
    const shell = CommandPromptFolderReaderTests.row(10, 4, 0, CommandPromptFolderReaderTests.CMD, "C:\\work\\");

    Assert.areEqual("null opened 10,11 left 0", await CommandPromptFolderReaderTests.readAsync(
      [shell, CommandPromptFolderReaderTests.row(11, 10, 5, CommandPromptFolderReaderTests.NOTEPAD, "C:\\work\\")]));
    Assert.areEqual("null opened 10,11,12 left 0", await CommandPromptFolderReaderTests.readAsync(
      [shell, CommandPromptFolderReaderTests.row(11, 10, 5, CommandPromptFolderReaderTests.CMD, "C:\\a\\"),
        CommandPromptFolderReaderTests.row(12, 10, 6, CommandPromptFolderReaderTests.CMD, "C:\\b\\")]));
    Assert.areEqual("null opened 10,11 left 0", await CommandPromptFolderReaderTests.readAsync(
      [shell, CommandPromptFolderReaderTests.row(11, 10, 5, CommandPromptFolderReaderTests.CMD, "C:\\a\\", { isDenied: true })]));
  }

  @TestMethod
  @TestData("C:\\Users\\a\\cmd.exe")
  @TestData("C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe")
  @TestData(null)
  public async answersNullForAShellThatIsNotWindowsOwnCommandPrompt(program: string | null): Promise<void> {
    Assert.areEqual("null opened 10 left 0", await CommandPromptFolderReaderTests.readAsync([CommandPromptFolderReaderTests.row(10, 4, 0, program, "C:\\work\\")]));
  }

  @TestMethod
  public async answersNullForAShellItCannotOpenOrTimeOrWhoseIdAnotherProcessTook(): Promise<void> {
    const { CMD: cmd } = CommandPromptFolderReaderTests;

    Assert.areEqual("null opened 10 left 0", await CommandPromptFolderReaderTests.readAsync([]));
    Assert.areEqual("null opened 10 left 0", await CommandPromptFolderReaderTests.readAsync([CommandPromptFolderReaderTests.row(10, 4, 0, cmd, "C:\\work\\", { isDenied: true })]));
    Assert.areEqual("null opened 10 left 0", await CommandPromptFolderReaderTests.readAsync([CommandPromptFolderReaderTests.row(10, 4, 0, cmd, "C:\\work\\", { isUntimed: true })]));
    Assert.areEqual("null opened 10 left 0", await CommandPromptFolderReaderTests.readAsync([CommandPromptFolderReaderTests.row(10, 4, 30_001, cmd, "C:\\work\\")]));
    Assert.areEqual("C:\\work opened 10 left 0", await CommandPromptFolderReaderTests.readAsync([CommandPromptFolderReaderTests.row(10, 4, 30_000, cmd, "C:\\work\\")]));
  }

  @TestMethod
  public async answersNullWithoutAFolderAndWithoutTheSystemsFolderName(): Promise<void> {
    const shell = CommandPromptFolderReaderTests.row(10, 4, 0, CommandPromptFolderReaderTests.CMD);

    Assert.areEqual("null opened 10 left 0", await CommandPromptFolderReaderTests.readAsync([shell]));
    Assert.areEqual("null opened  left 0", await CommandPromptFolderReaderTests.readAsync([shell], {}));
    Assert.areEqual("null opened  left 0", await CommandPromptFolderReaderTests.readAsync([shell], { SystemRoot: " " }));
  }

  @TestMethod
  @PlatformFixture.windowsOnly()
  public listsEveryProcessWithItsParentAndStartOnWindowsAlsoOneItCannotOpen(): void {
    const addon = new NativeAddon<IWindowsFolderAddon>(NativeAddon.locate("windows-process.node"), ["listProcessTimes", "openProcess", "readCreationTime", "closeHandle"]).load();
    const listed = addon.listProcessTimes();
    Assert.isTrue(Array.isArray(listed));
    const rows = new Map(Array.from(Object(listed), ([id, parentId, created]) => [id, [parentId, created]]));
    const handle = Object(addon.openProcess(process.pid, 0x1000)).valueOf();
    try {
      Assert.areEqual(`${process.ppid},${addon.readCreationTime(handle)}`, String(rows.get(process.pid)));
      Assert.isTrue(Object.isNumber(Object(addon.openProcess(4, 0x100410)).valueOf()));
      Assert.isTrue(rows.get(4)?.[1] > 0n && rows.get(4)?.[1] < rows.get(process.pid)?.[1]);
    }
    finally {
      addon.closeHandle(handle);
    }
  }

  @TestMethod
  @TestData("darwin")
  @TestData("linux")
  public async answersNullWithoutLoadingTheAddonOnAnotherSystem(platform: string): Promise<void> {
    const reader = new CommandPromptFolderReader(platform, "missing.node", CommandPromptFolderReaderTests.ENVIRONMENT);

    Assert.isNull(await reader.readAsync(10, new Date(CommandPromptFolderReaderTests.STARTED)));
  }

  @TestMethod
  @TestData("listProcessTimes: () => [[10, 4]]")
  @TestData("listProcessTimes: () => [['10', 4, 5n]]")
  @TestData("listProcessTimes: () => [[10, '4', 5n]]")
  @TestData("listProcessTimes: () => [[10, 4, 5]]")
  @TestData("listProcessTimes: () => 'none'")
  @TestData("openProcess: () => null")
  @TestData("readCreationTime: () => 5")
  @TestData("readImagePath: () => 5")
  @TestData("hasExited: () => 1")
  @TestData("readCurrentFolder: () => undefined")
  public async refusesAValueItDoesNotExpect(replaced: string): Promise<void> {
    const rows = [CommandPromptFolderReaderTests.row(10, 4, 0, CommandPromptFolderReaderTests.CMD, "C:\\"),
      CommandPromptFolderReaderTests.row(11, 10, 5, CommandPromptFolderReaderTests.CMD, "C:\\")];
    await using fake = await AddonModuleFixture.createAsync(`Object.assign(${CommandPromptFolderReaderTests.addon(rows)}, { ${replaced} })`);

    await Assert.throwsAsync(() => new CommandPromptFolderReader("win32", fake.file, CommandPromptFolderReaderTests.ENVIRONMENT).readAsync(10, new Date(CommandPromptFolderReaderTests.STARTED)),
      AddonUnexpectedValueException);
  }
}
