/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IDailyBackupRepair } from "@noldova/desktop.runtime";

export class BackupRepairFixture implements IDailyBackupRepair {
  private readonly bringBackAsync: IDailyBackupRepair["repairAsync"];

  public readonly script: string;

  public constructor(script: string, bringBackAsync: IDailyBackupRepair["repairAsync"] = () => Promise.resolve()) {
    this.script = script;
    this.bringBackAsync = bringBackAsync;
  }

  public repairAsync(backup: string, missing: string, signal: AbortSignal): Promise<void> {
    return this.bringBackAsync(backup, missing, signal);
  }
}
