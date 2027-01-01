/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile, readlink } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import type { IWindowsProcessApi } from "../../interfaces/i-windows-process-api.js";
import { AppImageSource } from "../../models/app-image-source.js";
import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";
import { PosixProcessApi } from "./posix-process-api.js";
import { WindowsProcessApi } from "./windows-process-api.js";

export class ProcessExecutableReader {
  private readonly platform: string;
  private readonly posix: Pick<PosixProcessApi, "readProcessPath">;
  private readonly windows: IWindowsProcessApi;
  private readonly processFolder: string;

  public constructor(platform: string, posix: Pick<PosixProcessApi, "readProcessPath">, windows: IWindowsProcessApi, processFolder: string = Resources.processFolder) {
    this.platform = platform;
    this.posix = posix;
    this.windows = windows;
    this.processFolder = processFolder;
  }

  public static create(platform: string): ProcessExecutableReader {
    return new ProcessExecutableReader(platform, PosixProcessApi.create(platform), WindowsProcessApi.create());
  }

  public isSame(executable: string, expected: string): boolean {
    if (this.platform === Resources.windowsPlatform)
      return path.win32.normalize(executable).toLowerCase() === path.win32.normalize(expected).toLowerCase();
    return path.posix.normalize(executable) === path.posix.normalize(expected);
  }

  public readAsync(processId: number): Promise<string | null> {
    return this.readProgramAsync(processId, true);
  }

  public readImageAsync(processId: number): Promise<string | null> {
    return this.readProgramAsync(processId, false);
  }

  private static toEnvironment(variables: readonly string[]): NodeJS.ProcessEnv {
    return Object.fromEntries(variables.filter(t => t.includes(Resources.environmentEntrySeparator)).map(t => {
      const at = t.indexOf(Resources.environmentEntrySeparator);
      return [t.slice(0, at), t.slice(at + 1)];
    }));
  }

  private async readProgramAsync(processId: number, findsAppImage: boolean): Promise<string | null> {
    if (this.platform === Resources.windowsPlatform)
      return this.readWindows(processId);
    if (this.platform === Resources.linuxPlatform)
      return await this.readLinuxAsync(processId, findsAppImage);
    return this.posix.readProcessPath(processId);
  }

  private readWindows(processId: number): string | null {
    const handle = this.windows.openProcess(processId, Resources.windowsQueryAccess);
    if (Object.isNumber(handle))
      return null;
    try {
      return this.windows.readImagePath(handle);
    }
    finally {
      this.windows.closeHandle(handle);
    }
  }

  private async readLinuxAsync(processId: number, findsAppImage: boolean): Promise<string | null> {
    const folder = path.posix.join(this.processFolder, String(processId));
    try {
      const executable = (await readlink(path.posix.join(folder, Resources.executableLink))).replace(Resources.deletedExecutablePattern, String.empty);
      if (!findsAppImage)
        return executable;
      const variables = (await readFile(path.posix.join(folder, Resources.environmentFile), Resources.utf8Encoding)).split(Resources.environmentSeparator);
      return AppImageSource.locateProgram(ProcessExecutableReader.toEnvironment(variables), executable);
    }
    catch (error) {
      if (SystemErrorCode.isAny(error, Resources.processGoneErrorCodes))
        return null;
      throw error;
    }
  }
}
