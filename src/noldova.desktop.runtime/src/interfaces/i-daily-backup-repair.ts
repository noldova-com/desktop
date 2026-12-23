/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IDailyBackupRepair {
  readonly script: string;

  repairAsync(backup: string, missing: string, signal: AbortSignal): Promise<boolean>;
}
