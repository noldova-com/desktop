/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DailyLoss } from "../../models/daily-loss.js";
import type { BackupHold } from "./backup-hold.js";

export class JudgedBackup {
  public readonly file: string;
  public readonly hold: BackupHold | null;
  public readonly isCovered: boolean;
  public readonly content: string;
  public readonly loss: DailyLoss | null;

  public constructor(file: string, hold: BackupHold | null, isCovered: boolean, content: string, loss: DailyLoss | null) {
    this.file = file;
    this.hold = hold;
    this.isCovered = isCovered;
    this.content = content;
    this.loss = loss;
  }

  public get isLetGo(): boolean {
    return this.hold?.isStillLetGo(this.content, this.loss) === true;
  }
}
