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
import { OpenedProcess } from "../../models/opened-process.js";
import { Resources } from "../../resources.js";
import { WindowsVariable } from "../environment/windows-variable.js";
import { NativeAddon } from "../native/native-addon.js";
import { WindowsProcessTableReader } from "./windows-process-table.reader.js";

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

  private static isRow(value: unknown): value is readonly [number, number, bigint] {
    return Array.isArray(value) && value.length === Resources.windowsProcessTimeRowLength && Object.isNumber(value[0]) && Object.isNumber(value[1]) && Object.isBigInt(value[2]);
  }

  public readAsync(processId: number, started: Date): Promise<string | null> {
    return Promise.try(() => this.read(processId, started));
  }

  private read(processId: number, started: Date): string | null {
    if (this.platform !== Resources.windowsPlatform || this.programs.length === 0)
      return null;
    const handles: bigint[] = [];
    try {
      const own = this.open(processId, handles);
      return Object.isNull(own) || WindowsProcessTableReader.toMilliseconds(own.created) > started.getTime() + Resources.pseudoTerminalStartMilliseconds
        ? null
        : this.readWaiting(own, handles);
    }
    finally {
      for (const handle of handles)
        this.addon.load().closeHandle(handle);
    }
  }

  private readWaiting(own: OpenedProcess, handles: bigint[]): string | null {
    const listed = this.addon.expect(this.addon.load().listProcessTimes(),
      (t): t is readonly (readonly [number, number, bigint])[] => Array.isArray(t) && t.every(u => CommandPromptFolderReader.isRow(u)));
    const passed = new Set<number>();
    let current = own;
    while (this.isCommandPrompt(current)) {
      passed.add(current.processId);
      const children = this.openChildren(listed.filter(([t, u, v]) => u === current.processId && !passed.has(t) && v >= current.created), handles);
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
    const folder = this.addon.expect(this.addon.load().readCurrentFolder(opened.handle), (t): t is string | null => Object.isString(t) || Object.isNull(t));
    return Object.isNull(folder) || Resources.windowsDriveRootPattern.test(folder) || !folder.endsWith(path.win32.sep) ? folder : folder.slice(0, -1);
  }

  private openChildren(listed: readonly (readonly [number, number, bigint])[], handles: bigint[]): readonly OpenedProcess[] | null {
    const children: OpenedProcess[] = [];
    for (const [processId, , created] of listed) {
      const child = this.open(processId, handles);
      if (Object.isNull(child) || child.created !== created)
        return null;
      if (!this.addon.expect(this.addon.load().hasExited(child.handle), Object.isBoolean))
        children.push(child);
    }
    return children;
  }

  private open(processId: number, handles: bigint[]): OpenedProcess | null {
    const handle = this.addon.expect(this.addon.load().openProcess(processId, Resources.windowsFolderAccess),
      (t): t is bigint | number => Object.isBigInt(t) || Object.isNumber(t));
    if (Object.isNumber(handle))
      return null;
    handles.push(handle);
    const created = this.addon.expect(this.addon.load().readCreationTime(handle), (t): t is bigint | null => Object.isBigInt(t) || Object.isNull(t));
    return Object.isNull(created) ? null : new OpenedProcess(processId, handle, created);
  }

  private isCommandPrompt(opened: OpenedProcess): boolean {
    const program = this.addon.expect(this.addon.load().readImagePath(opened.handle), (t): t is string | null => Object.isString(t) || Object.isNull(t));
    return !Object.isNull(program) && this.programs.includes(program.toLowerCase());
  }
}
