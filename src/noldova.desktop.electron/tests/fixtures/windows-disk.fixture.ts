/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { win32 } from "node:path";

import "@noldova/context.core";
import { type IDiskFiles, type IDiskFileStatus, type IDiskSpace, ProgramException } from "@noldova/desktop.electron";

import { DiskFileStatusFixture } from "./disk-file-status.fixture.js";
import { DiskSpaceFixture } from "./disk-space.fixture.js";

export class WindowsDiskFixture implements IDiskFiles {
  public static readonly FOLDER: string = "C:\\data";
  public static readonly ITEM: string = "draft.txt";
  public static readonly MEBIBYTE: number = 1_048_576;

  private static readonly VOLUME: string = "{0b3e1c52-0000-0000-0000-100000000000}";
  private static readonly BIN_KEY: string = "HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Explorer\\BitBucket";

  public readonly programs: string[] = [];
  public size: number = 1;
  public sizeOnceRead: number | null = null;
  public isFile: boolean = true;
  public itemVolume: number = 1;
  public volumeAnswer: string = `    \\\\?\\Volume${WindowsDiskFixture.VOLUME}\\\r\n`;
  public settings: string | null = WindowsDiskFixture.settingsOf(["MaxCapacity    REG_DWORD    0x64", "NukeOnDelete    REG_DWORD    0x0"]);
  public policies: readonly string[] = [];
  public driveKind: string = "Fixed";
  public failingProgram: string | null = null;

  public static settingsOf(values: readonly string[]): string {
    return WindowsDiskFixture.settingsOfVolume(WindowsDiskFixture.VOLUME.toUpperCase(), values);
  }

  public static settingsOfVolume(volume: string, values: readonly string[]): string {
    const { BIN_KEY } = WindowsDiskFixture;
    const other = `${BIN_KEY}\\Volume\\{11111111-0000-0000-0000-100000000000}\r\n    MaxCapacity    REG_DWORD    0x1\r\n    NukeOnDelete    REG_DWORD    0x1`;
    return `\r\n${BIN_KEY}\r\n    LastEnum    REG_BINARY    00\r\n\r\n${other}\r\n\r\n${BIN_KEY}\\Volume\\${volume}\r\n${values.map(t => `    ${t}\r\n`).join("")}`;
  }

  public lstat(file: string): Promise<IDiskFileStatus> {
    const isItem = file === win32.join(WindowsDiskFixture.FOLDER, WindowsDiskFixture.ITEM);
    return Promise.resolve(new DiskFileStatusFixture(this.size, isItem ? this.itemVolume : 1, isItem && this.isFile));
  }

  public realpath(file: string): Promise<string> {
    return Promise.resolve(file);
  }

  public statfs(): Promise<IDiskSpace> {
    return Promise.resolve(new DiskSpaceFixture());
  }

  public answer(file: string, programArguments: readonly string[]): Promise<string> | null {
    const program = win32.basename(file);
    if (!["mountvol.exe", "reg.exe", "powershell.exe"].includes(program))
      return null;
    this.programs.push([file, ...programArguments].join(" "));
    this.size = this.sizeOnceRead ?? this.size;
    if (program === this.failingProgram)
      return Promise.reject(new ProgramException(file, Object.assign(new Error("The program ran too long."), { code: null })));
    if (program === "mountvol.exe")
      return Promise.resolve(this.volumeAnswer);
    if (program === "powershell.exe")
      return Promise.resolve(`${this.driveKind}\r\n`);
    const key = programArguments[1] ?? String.empty;
    const answer = key.endsWith("BitBucket") ? this.settings : this.policies.find(t => t.startsWith(key)) ?? null;
    return Object.isNull(answer) ? Promise.reject(new ProgramException(file, Object.assign(new Error("The key was not found."), { code: 1 }))) : Promise.resolve(answer);
  }
}
