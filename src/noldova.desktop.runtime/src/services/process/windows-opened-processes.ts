/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWindowsOpenedProcessAddon } from "../../interfaces/i-windows-opened-process-addon.js";
import { OpenedProcess } from "../../models/opened-process.js";
import { Resources } from "../../resources.js";
import type { NativeAddon } from "../native/native-addon.js";
import { WindowsProcessTableReader } from "./windows-process-table.reader.js";

export class WindowsOpenedProcesses {
  private readonly addon: NativeAddon<IWindowsOpenedProcessAddon>;
  private readonly access: number;
  private readonly handles: bigint[] = [];

  public constructor(addon: NativeAddon<IWindowsOpenedProcessAddon>, access: number) {
    this.addon = addon;
    this.access = access;
  }

  public static isTextOrNull(value: unknown): value is string | null {
    return Object.isString(value) || Object.isNull(value);
  }

  private static isRow(value: unknown): value is readonly [number, number, bigint] {
    return Array.isArray(value) && value.length === Resources.windowsProcessTimeRowLength && Object.isNumber(value[0]) && Object.isNumber(value[1]) && Object.isBigInt(value[2]);
  }

  public list(): readonly (readonly [number, number, bigint])[] {
    return this.addon.expect(this.addon.load().listProcessTimes(),
      (t): t is readonly (readonly [number, number, bigint])[] => Array.isArray(t) && t.every(u => WindowsOpenedProcesses.isRow(u)));
  }

  public openStarted(processId: number, started: Date): OpenedProcess | null {
    const opened = this.open(processId);
    return Object.isNull(opened) || WindowsProcessTableReader.toMilliseconds(opened.created) > started.getTime() + Resources.pseudoTerminalStartMilliseconds
      ? null
      : opened;
  }

  public open(processId: number): OpenedProcess | null {
    const handle = this.addon.expect(this.addon.load().openProcess(processId, this.access),
      (t): t is bigint | number => Object.isBigInt(t) || Object.isNumber(t));
    if (Object.isNumber(handle))
      return null;
    this.handles.push(handle);
    const created = this.addon.expect(this.addon.load().readCreationTime(handle), (t): t is bigint | null => Object.isBigInt(t) || Object.isNull(t));
    return Object.isNull(created) ? null : new OpenedProcess(processId, handle, created);
  }

  public hasExited(opened: OpenedProcess): boolean {
    return this.addon.expect(this.addon.load().hasExited(opened.handle), Object.isBoolean);
  }

  public readProgram(opened: OpenedProcess): string | null {
    return this.addon.expect(this.addon.load().readImagePath(opened.handle), WindowsOpenedProcesses.isTextOrNull);
  }

  public close(): void {
    for (const handle of this.handles.splice(0))
      this.addon.load().closeHandle(handle);
  }
}
