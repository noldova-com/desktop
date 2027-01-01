/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { mkdir, realpath, symlink, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { ProcessExecutableReader } from "../../../src/services/process/process-executable.reader.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { ReportingProgramFixture } from "../../fixtures/reporting-program.fixture.js";
import { WindowsProcessApiFixture } from "../../fixtures/windows-process-api.fixture.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class ProcessExecutableReaderTests {
  private static readonly MAC_PROGRAM: string = "/Applications/Sample.app/Contents/MacOS/Sample";

  @TestMethod
  public async readsAWindowsProcesssImagePathAndClosesItsHandleOrNothingForAProcessItCannotOpen(): Promise<void> {
    const windows = new WindowsProcessApiFixture(["4100\t1\t1700000000000\tC:\\Program Files\\Sample\\Sample.exe\n"]);
    windows.listProcesses();
    const reader = new ProcessExecutableReader("win32", { readProcessPath: () => null }, windows);

    Assert.areEqual("C:\\Program Files\\Sample\\Sample.exe", await reader.readAsync(4100));
    Assert.isNull(await reader.readAsync(4200));
    Assert.areEqual(0, windows.openHandles);
  }

  @TestMethod
  public async readsAMacProcesssProgramPathFromTheAddon(): Promise<void> {
    const reader = new ProcessExecutableReader("darwin", { readProcessPath: t => t === 4100 ? ProcessExecutableReaderTests.MAC_PROGRAM : null }, new WindowsProcessApiFixture());

    Assert.areEqual(ProcessExecutableReaderTests.MAC_PROGRAM, await reader.readAsync(4100));
    Assert.isNull(await reader.readAsync(4200));
  }

  @TestMethod
  public async readsNothingForALinuxProcessThatIsGone(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();

    Assert.isNull(await new ProcessExecutableReader("linux", { readProcessPath: () => null }, new WindowsProcessApiFixture(), folder.path).readAsync(4100));
  }

  @TestMethod
  public async readsALinuxProcesssExecutableLinkWhateverItsEnvironmentHolds(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const program = path.join(folder.path, "program");
    const processFolder = path.join(folder.path, "proc", "4100");
    await mkdir(program);
    await mkdir(processFolder, { recursive: true });
    await symlink(program, path.join(processFolder, "exe"), "junction");
    await writeFile(path.join(processFolder, "environ"), "HOME=/home/sample\0WITHOUT_SEPARATOR\0EMPTY=\0");

    const reader = new ProcessExecutableReader("linux", { readProcessPath: () => null }, new WindowsProcessApiFixture(), path.join(folder.path, "proc"));

    Assert.areEqual(await realpath(program), await realpath(await reader.readAsync(4100) ?? String.empty));
    Assert.areEqual(await realpath(program), await realpath(await reader.readImageAsync(4100) ?? String.empty));
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async readsALinuxProcesssExecutableReplacedSinceItStartedAsTheProgramItWas(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const program = path.join(folder.path, "program");
    const processFolder = path.join(folder.path, "proc", "4100");
    await mkdir(processFolder, { recursive: true });
    await symlink(`${program} (deleted)`, path.join(processFolder, "exe"));
    await writeFile(path.join(processFolder, "environ"), "HOME=/home/sample\0");

    const executable = await new ProcessExecutableReader("linux", { readProcessPath: () => null }, new WindowsProcessApiFixture(), path.join(folder.path, "proc")).readAsync(4100);

    Assert.areEqual(program, executable);
  }

  @TestMethod
  public async throwsWhenALinuxProcesssExecutableIsNoLink(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const processFolder = path.join(folder.path, "proc", "4100");
    await mkdir(processFolder, { recursive: true });
    await writeFile(path.join(processFolder, "exe"), String.empty);

    const error = await Assert.throwsAsync(() => new ProcessExecutableReader("linux", { readProcessPath: () => null }, new WindowsProcessApiFixture(), path.join(folder.path, "proc")).readAsync(4100), Error);

    Assert.isTrue(error.message.includes("EINVAL") || error.message.includes("UNKNOWN"), error.message);
  }

  @TestMethod
  @PlatformFixture.linuxOnly()
  public async readsALinuxProcesssExecutableOrTheAppImageItRunsFrom(): Promise<void> {
    const executable = await realpath(process.execPath);
    const image = "/opt/Sample/Sample.AppImage";
    const child = spawn(process.execPath, ["-e", "process.stdout.write('ready'); setInterval(() => {}, 1000);"],
      { env: { APPIMAGE: image, APPDIR: path.dirname(executable) }, stdio: ["ignore", "pipe", "pipe"] });
    await using _program = await ReportingProgramFixture.followAsync(child);
    const reader = ProcessExecutableReader.create("linux");

    Assert.areEqual(executable, await reader.readAsync(process.pid));
    Assert.areEqual(image, await reader.readAsync(child.pid ?? 0));
    Assert.areEqual(executable, await reader.readImageAsync(child.pid ?? 0));
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async readsAMacProcesssProgramPath(): Promise<void> {
    Assert.areEqual(await realpath(process.execPath), await ProcessExecutableReader.create("darwin").readAsync(process.pid));
  }

  @TestMethod
  @PlatformFixture.windowsOnly()
  public async readsAWindowsProcesssImagePath(): Promise<void> {
    const reader = ProcessExecutableReader.create("win32");

    Assert.isTrue(reader.isSame(await reader.readAsync(process.pid) ?? String.empty, process.execPath));
  }

  @TestMethod
  public comparesPathsWithoutCaseOnWindowsOnly(): void {
    const windows = new ProcessExecutableReader("win32", { readProcessPath: () => null }, new WindowsProcessApiFixture());
    const posix = new ProcessExecutableReader("linux", { readProcessPath: () => null }, new WindowsProcessApiFixture());

    Assert.isTrue(windows.isSame("C:\\Program Files\\Sample\\SAMPLE.exe", "c:\\program files\\sample\\..\\sample\\Sample.exe"));
    Assert.isFalse(windows.isSame("C:\\Program Files\\Sample\\Sample.exe", "C:\\Program Files\\Other\\Sample.exe"));
    Assert.isTrue(posix.isSame("/opt/Sample/sample", "/opt/Sample/../Sample/sample"));
    Assert.isFalse(posix.isSame("/opt/Sample/Sample", "/opt/Sample/sample"));
  }
}
