/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";

import type { IWindowsFolderAddon } from "../../interfaces/i-windows-folder-addon.js";
import type { OpenedProcess } from "../../models/opened-process.js";
import { Resources } from "../../resources.js";
import { WindowsVariable } from "../environment/windows-variable.js";
import { NativeAddon } from "../native/native-addon.js";
import { WindowsOpenedProcesses } from "./windows-opened-processes.js";

export class CommandPromptFolderReader {
  private readonly platform: string;
  private readonly addon: NativeAddon<IWindowsFolderAddon>;
  private readonly programs: readonly string[];

  public constructor(platform: string, file: string, environment: NodeJS.ProcessEnv) {
    this.platform = platform;
    this.addon = new NativeAddon<IWindowsFolderAddon>(file, Resources.windowsFolderFunctions);
    const systemRoot = WindowsVariable.read(environment, Resources.systemRootVariable);
    this.programs = Object.isUndefined(systemRoot) || String.isNullOrWhitespace(systemRoot)
      ? []
      : Resources.commandPromptFolders.map(t => path.win32.join(systemRoot, t, Resources.commandShellName).toLowerCase());
  }

  public static create(platform: string, environment: NodeJS.ProcessEnv): CommandPromptFolderReader {
    return new CommandPromptFolderReader(platform, NativeAddon.locate(Resources.windowsAddonFile), environment);
  }

  private static openChildren(processes: WindowsOpenedProcesses, listed: readonly (readonly [number, number, bigint])[]): readonly OpenedProcess[] | null {
    const children: OpenedProcess[] = [];
    for (const [processId, , created] of listed) {
      const child = processes.open(processId);
      if (Object.isNull(child) || child.created !== created)
        return null;
      if (!processes.hasExited(child))
        children.push(child);
    }
    return children;
  }

  public readAsync(processId: number, started: Date): Promise<string | null> {
    return Promise.try(() => this.read(processId, started));
  }

  private read(processId: number, started: Date): string | null {
    if (this.platform !== Resources.windowsPlatform || this.programs.length === 0)
      return null;
    const processes = new WindowsOpenedProcesses(this.addon, Resources.windowsFolderAccess);
    try {
      const own = processes.openStarted(processId, started);
      return Object.isNull(own) ? null : this.readWaiting(processes, own);
    }
    finally {
      processes.close();
    }
  }

  private readWaiting(processes: WindowsOpenedProcesses, own: OpenedProcess): string | null {
    const listed = processes.list();
    const passed = new Set<number>();
    let current = own;
    while (this.isCommandPrompt(processes, current)) {
      passed.add(current.processId);
      const children = CommandPromptFolderReader.openChildren(processes, listed.filter(([t, u, v]) => u === current.processId && !passed.has(t) && v >= current.created));
      if (Object.isNull(children) || children.length > 1)
        return null;
      const child = children[0];
      if (Object.isUndefined(child))
        return this.readFolder(current);
      current = child;
    }
    return null;
  }

  private readFolder(opened: OpenedProcess): string | null {
    const folder = this.addon.expect(this.addon.load().readCurrentFolder(opened.handle), WindowsOpenedProcesses.isTextOrNull);
    return Object.isNull(folder) || Resources.windowsDriveRootPattern.test(folder) || !folder.endsWith(path.win32.sep) ? folder : folder.slice(0, -1);
  }

  private isCommandPrompt(processes: WindowsOpenedProcesses, opened: OpenedProcess): boolean {
    const program = processes.readProgram(opened);
    return !Object.isNull(program) && this.programs.includes(program.toLowerCase());
  }
}
