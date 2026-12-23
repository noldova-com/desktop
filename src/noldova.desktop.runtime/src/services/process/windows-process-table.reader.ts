/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IProcessTableReader } from "../../interfaces/i-process-table.reader.js";
import type { IWindowsProcessApi } from "../../interfaces/i-windows-process-api.js";
import { ProcessTable } from "../../models/process-table.js";
import { ProcessTableEntry } from "../../models/process-table-entry.js";
import { Resources } from "../../resources.js";
import type { ProcessClock } from "./process-clock.js";

export class WindowsProcessTableReader implements IProcessTableReader {
  private readonly api: IWindowsProcessApi;
  private readonly clock: ProcessClock;

  public constructor(api: IWindowsProcessApi, clock: ProcessClock) {
    this.api = api;
    this.clock = clock;
  }

  public static toMilliseconds(fileTime: bigint): number {
    return Number(fileTime / Resources.fileTimeUnitsPerMillisecond) - Resources.fileTimeEpochMilliseconds;
  }

  public static readEntry(api: IWindowsProcessApi, processId: number, parentId: number): ProcessTableEntry | null {
    const handle = api.openProcess(processId, Resources.windowsQueryAccess);
    if (Object.isNumber(handle))
      return null;
    try {
      const created = api.readCreationTime(handle);
      if (Object.isNull(created))
        return null;
      const started = WindowsProcessTableReader.toMilliseconds(created);
      return new ProcessTableEntry(
        processId,
        parentId,
        null,
        started,
        started - Resources.windowsStartMargin,
        started + Resources.windowsStartMargin,
        api.readImagePath(handle),
        api.readConsoleHost(handle) ?? 0,
        false,
        api.readSubsystem(handle));
    }
    finally {
      api.closeHandle(handle);
    }
  }

  public async readAsync(): Promise<ProcessTable> {
    const taken = this.clock.now();
    const listed = this.api.listProcesses();
    return new ProcessTable(listed.flatMap(([processId, parentId]) => {
      const entry = WindowsProcessTableReader.readEntry(this.api, processId, parentId);
      return Object.isNull(entry) || entry.earliest > taken ? [] : [entry];
    }));
  }
}
