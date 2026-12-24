/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { HeldBackup } from "./held-backup.js";

export class DailyBackupStatus {
  public readonly file: string | null;
  public readonly madeAt: string | null;
  public readonly size: number | null;
  public readonly problem: string | null;
  public readonly held: readonly HeldBackup[];
  public readonly stoppedSince: string | null;

  public constructor(file: string | null, madeAt: string | null, size: number | null, problem: string | null, held: readonly HeldBackup[] = [],
    stoppedSince: string | null = null) {
    this.file = file;
    this.madeAt = madeAt;
    this.size = size;
    this.problem = problem;
    this.held = held;
    this.stoppedSince = stoppedSince;
  }
}
