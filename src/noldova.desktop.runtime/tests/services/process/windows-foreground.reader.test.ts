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

import type { IWindowsForegroundAddon } from "../../../src/interfaces/i-windows-foreground-addon.js";
import { NativeAddon } from "../../../src/services/native/native-addon.js";
import { WindowsForegroundReader } from "../../../src/services/process/windows-foreground.reader.js";
import { AddonModuleFixture } from "../../fixtures/addon-module.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { WindowsProcessApiFixture } from "../../fixtures/windows-process-api.fixture.js";

@TestClass
export class WindowsForegroundReaderTests {
  private static readonly STARTED: number = 1_800_000_000_000;
  private static readonly CMD: string = "C:\\Windows\\System32\\cmd.exe";
  private static readonly PING: string = "C:\\Windows\\System32\\PING.EXE";
  private static readonly BASH: string = "C:\\Program Files\\Git\\bin\\bash.exe";
  private static readonly INNER_BASH: string = "C:\\Program Files\\Git\\usr\\bin\\bash.exe";

  private static row(processId: number, parentId: number, later: number, program: string | null, line: string | null,
    fields: Readonly<Record<string, boolean | number | string | null>> = {}): string {
    const created = String(WindowsProcessApiFixture.toFileTime(WindowsForegroundReaderTests.STARTED + later));
    return `[${processId}, ${JSON.stringify({ parentId, created, program, line, host: 7, ...fields })}]`;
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
          if (!processes.has(id) || of(id).isDenied || access !== 0x101000)
            return 5;
          open.push(id);
          return BigInt(id);
        },
        readCreationTime: handle => of(handle).isUntimed ? null : BigInt(of(handle).created),
        readConsoleHost: handle => of(handle).host,
        readImagePath: handle => of(handle).program,
        readCommandLine: handle => of(handle).line,
        hasExited: handle => of(handle).isExited === true,
        closeHandle: handle => void open.splice(open.indexOf(Number(handle)), 1)
      };
    })()`;
  }

  private static async readAsync(rows: readonly string[]): Promise<string> {
    await using fake = await AddonModuleFixture.createAsync(WindowsForegroundReaderTests.addon(rows));
    const foreground = await new WindowsForegroundReader(fake.file).readAsync(10, new Date(WindowsForegroundReaderTests.STARTED));
    const { opened, open } = createRequire(import.meta.url)(fake.file);
    const read = Object.isNull(foreground) ? null : `${foreground.group} ${foreground.program} ${foreground.commandLine} ${foreground.isTerminalProgram}`;
    return `${read} opened ${opened.join(",")} left ${open.length}`;
  }

  @TestMethod
  public async answersTheShellsChildWithItsProgramAndCommandLineAndNullWithoutOne(): Promise<void> {
    const { CMD: cmd, PING: ping } = WindowsForegroundReaderTests;
    const shell = WindowsForegroundReaderTests.row(10, 4, 0, cmd, "cmd.exe /k");
    const other = WindowsForegroundReaderTests.row(99, 4, 5, ping, "ping other");

    Assert.areEqual("null opened 10 left 0", await WindowsForegroundReaderTests.readAsync([other, shell]));
    Assert.areEqual(`11 ${ping} ping -t localhost false opened 10,11 left 0`, await WindowsForegroundReaderTests.readAsync(
      [other, shell, WindowsForegroundReaderTests.row(11, 10, 5, ping, "ping -t localhost"), WindowsForegroundReaderTests.row(12, 11, 6, cmd, "cmd /c x")]));
    Assert.areEqual("11 null null false opened 10,11 left 0", await WindowsForegroundReaderTests.readAsync(
      [shell, WindowsForegroundReaderTests.row(11, 10, 5, null, null)]));
  }

  @TestMethod
  public async answersTheFirstStartedOfSeveralChildren(): Promise<void> {
    const { CMD: cmd, PING: ping } = WindowsForegroundReaderTests;

    Assert.areEqual(`12 ${ping} ping first false opened 10,12 left 0`, await WindowsForegroundReaderTests.readAsync([
      WindowsForegroundReaderTests.row(10, 4, 0, cmd, "cmd.exe"),
      WindowsForegroundReaderTests.row(11, 10, 9, ping, "ping second"),
      WindowsForegroundReaderTests.row(12, 10, 5, ping, "ping first")
    ]));
  }

  @TestMethod
  public async passesOverChildrenOfAnotherConsoleThatEndedCannotBeOpenedOrOnlyHaveAReusedId(): Promise<void> {
    const { CMD: cmd, PING: ping } = WindowsForegroundReaderTests;
    const listed = String(WindowsProcessApiFixture.toFileTime(WindowsForegroundReaderTests.STARTED + 5));

    Assert.areEqual("null opened 10,11,12,13,14,15 left 0", await WindowsForegroundReaderTests.readAsync([
      WindowsForegroundReaderTests.row(10, 4, 0, cmd, "cmd.exe"),
      WindowsForegroundReaderTests.row(11, 10, 1, ping, "ping", { host: 8 }),
      WindowsForegroundReaderTests.row(12, 10, 2, ping, "ping", { host: null }),
      WindowsForegroundReaderTests.row(13, 10, 3, ping, "ping", { isExited: true }),
      WindowsForegroundReaderTests.row(14, 10, 4, ping, "ping", { isDenied: true }),
      WindowsForegroundReaderTests.row(15, 10, 9, ping, "ping", { listed }),
      WindowsForegroundReaderTests.row(16, 10, -5, ping, "ping")
    ]));
  }

  @TestMethod
  public async passesThroughAShellThatStartsItselfAgainWithTheSameArguments(): Promise<void> {
    const { BASH: bash, INNER_BASH: inner, PING: ping } = WindowsForegroundReaderTests;
    const rows = [WindowsForegroundReaderTests.row(10, 4, 0, bash, `"${bash}" --login -i`), WindowsForegroundReaderTests.row(11, 10, 5, inner, "BASH.EXE --login -i ")];

    Assert.areEqual("null opened 10,11 left 0", await WindowsForegroundReaderTests.readAsync(rows));
    Assert.areEqual(`12 ${ping} ping false opened 10,11,12 left 0`, await WindowsForegroundReaderTests.readAsync([...rows, WindowsForegroundReaderTests.row(12, 11, 6, ping, "ping")]));
    Assert.areEqual(`13 ${ping} ping false opened 10,11,12,13 left 0`, await WindowsForegroundReaderTests.readAsync([
      ...rows, WindowsForegroundReaderTests.row(12, 11, 6, inner, "BASH.EXE --login -i"), WindowsForegroundReaderTests.row(13, 11, 7, ping, "ping")]));
    Assert.areEqual(`11 ${inner} bash build.sh false opened 10,11 left 0`, await WindowsForegroundReaderTests.readAsync(
      [rows[0] ?? String.empty, WindowsForegroundReaderTests.row(11, 10, 5, inner, "bash build.sh")]));
    Assert.areEqual(`11 ${inner} null false opened 10,11 left 0`, await WindowsForegroundReaderTests.readAsync(
      [rows[0] ?? String.empty, WindowsForegroundReaderTests.row(11, 10, 5, inner, null)]));
  }

  @TestMethod
  public async answersNullForAShellItCannotReadOrWhoseIdAnotherProcessTook(): Promise<void> {
    const { CMD: cmd, PING: ping } = WindowsForegroundReaderTests;
    const child = WindowsForegroundReaderTests.row(11, 10, 40_000, ping, "ping");
    const readAsync = (later: number, program: string | null, line: string | null, fields: Readonly<Record<string, boolean | null>> = {}): Promise<string> =>
      WindowsForegroundReaderTests.readAsync([WindowsForegroundReaderTests.row(10, 4, later, program, line, fields), child]);

    Assert.areEqual("null opened 10 left 0", await WindowsForegroundReaderTests.readAsync([child]));
    Assert.areEqual("null opened 10 left 0", await readAsync(0, cmd, "cmd", { isDenied: true }));
    Assert.areEqual("null opened 10 left 0", await readAsync(0, cmd, "cmd", { isUntimed: true }));
    Assert.areEqual("null opened 10 left 0", await readAsync(0, cmd, "cmd", { host: null }));
    Assert.areEqual("null opened 10 left 0", await readAsync(0, null, "cmd"));
    Assert.areEqual("null opened 10 left 0", await readAsync(0, cmd, null));
    Assert.areEqual("null opened 10 left 0", await readAsync(30_001, cmd, "cmd"));
    Assert.areEqual(`11 ${ping} ping false opened 10,11 left 0`, await readAsync(30_000, cmd, "cmd"));
  }

  @TestMethod
  @PlatformFixture.windowsOnly()
  public readsAProcessesCommandLineWithItsQuotesOnWindows(): void {
    const addon = new NativeAddon<IWindowsForegroundAddon>(NativeAddon.locate("windows-process.node"), ["openProcess", "readCommandLine", "closeHandle"]).load();
    const handle = Object(addon.openProcess(process.pid, 0x1000)).valueOf();
    try {
      const line = String(addon.readCommandLine(handle));

      Assert.isTrue(line.toLowerCase().includes("node") && line.includes(process.argv.at(-1) ?? "missing"), line);
    }
    finally {
      addon.closeHandle(handle);
    }
  }

  @TestMethod
  @TestData("listProcessTimes: () => [[10, 4]]")
  @TestData("openProcess: () => null")
  @TestData("readCreationTime: () => 5")
  @TestData("readConsoleHost: () => '7'")
  @TestData("readImagePath: () => 5")
  @TestData("readCommandLine: () => undefined")
  @TestData("hasExited: () => 1")
  public async refusesAValueItDoesNotExpect(replaced: string): Promise<void> {
    const rows = [WindowsForegroundReaderTests.row(10, 4, 0, WindowsForegroundReaderTests.CMD, "cmd"), WindowsForegroundReaderTests.row(11, 10, 5, WindowsForegroundReaderTests.PING, "ping")];
    await using fake = await AddonModuleFixture.createAsync(`Object.assign(${WindowsForegroundReaderTests.addon(rows)}, { ${replaced} })`);

    await Assert.throwsAsync(() => new WindowsForegroundReader(fake.file).readAsync(10, new Date(WindowsForegroundReaderTests.STARTED)), AddonUnexpectedValueException);
  }
}
