/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DailyBackupStatus } from "../models/daily-backup-status.js";
import type { IDailyBackupRepair } from "./i-daily-backup-repair.js";

export interface IModuleDailyBackup {
  turn(isOn: boolean): void;

  repairWith(repair: IDailyBackupRepair): void;

  readStatusAsync(): Promise<DailyBackupStatus>;

  letGoAsync(madeAt: readonly string[]): Promise<boolean>;

  onChanged(listener: () => void): () => void;
}
