/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";

import type { IWindowsForegroundAddon } from "../../interfaces/i-windows-foreground-addon.js";
import { ForegroundProcess } from "../../models/foreground-process.js";
import type { OpenedProcess } from "../../models/opened-process.js";
import { Resources } from "../../resources.js";
import { NativeAddon } from "../native/native-addon.js";
import { WindowsOpenedProcesses } from "./windows-opened-processes.js";

export class WindowsForegroundReader {
  private readonly addon: NativeAddon<IWindowsForegroundAddon>;

  public constructor(file: string) {
    this.addon = new NativeAddon<IWindowsForegroundAddon>(file, Resources.windowsForegroundFunctions);
  }

  public static create(): WindowsForegroundReader {
    return new WindowsForegroundReader(NativeAddon.locate(Resources.windowsAddonFile));
  }

  private static isCopy(program: string | null, commandLine: string | null, ownProgram: string, ownCommandLine: string): boolean {
    return !Object.isNull(program) && !Object.isNull(commandLine)
      && path.win32.basename(program).toLowerCase() === path.win32.basename(ownProgram).toLowerCase()
      && WindowsForegroundReader.argumentsOf(commandLine) === WindowsForegroundReader.argumentsOf(ownCommandLine);
  }

  private static argumentsOf(commandLine: string): string {
    return commandLine.replace(Resources.windowsProgramTokenPattern, String.empty).trim();
  }

  public readAsync(processId: number, started: Date): Promise<ForegroundProcess | null> {
    return Promise.try(() => this.read(processId, started));
  }

  private read(processId: number, started: Date): ForegroundProcess | null {
    const processes = new WindowsOpenedProcesses(this.addon, Resources.windowsForegroundAccess);
    try {
      const own = processes.openStarted(processId, started);
      return Object.isNull(own) ? null : this.readCommand(processes, own);
    }
    finally {
      processes.close();
    }
  }

  private readCommand(processes: WindowsOpenedProcesses, own: OpenedProcess): ForegroundProcess | null {
    const host = this.readConsoleHost(own);
    const ownProgram = processes.readProgram(own);
    const ownCommandLine = this.readCommandLine(own);
    if (Object.isNull(host) || Object.isNull(ownProgram) || Object.isNull(ownCommandLine))
      return null;
    const listed = processes.list().toSorted(([, , t], [, , u]) => Number(t - u));
    return this.findCommand(processes, listed, own, host, ownProgram, ownCommandLine);
  }

  private findCommand(processes: WindowsOpenedProcesses, listed: readonly (readonly [number, number, bigint])[], shell: OpenedProcess, host: number, ownProgram: string,
    ownCommandLine: string): ForegroundProcess | null {
    for (const [processId, , created] of listed.filter(([t, u, v]) => u === shell.processId && t !== shell.processId && v >= shell.created)) {
      const child = processes.open(processId);
      if (Object.isNull(child) || child.created !== created || processes.hasExited(child) || this.readConsoleHost(child) !== host)
        continue;
      const program = processes.readProgram(child);
      const commandLine = this.readCommandLine(child);
      if (!WindowsForegroundReader.isCopy(program, commandLine, ownProgram, ownCommandLine))
        return new ForegroundProcess(child.processId, program, commandLine, ownProgram, ownCommandLine);
      const command = this.findCommand(processes, listed, child, host, ownProgram, ownCommandLine);
      if (!Object.isNull(command))
        return command;
    }
    return null;
  }

  private readConsoleHost(opened: OpenedProcess): number | null {
    return this.addon.expect(this.addon.load().readConsoleHost(opened.handle), (t): t is number | null => Object.isNumber(t) || Object.isNull(t));
  }

  private readCommandLine(opened: OpenedProcess): string | null {
    return this.addon.expect(this.addon.load().readCommandLine(opened.handle), WindowsOpenedProcesses.isTextOrNull);
  }
}
