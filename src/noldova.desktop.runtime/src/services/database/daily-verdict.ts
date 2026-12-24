/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { DailyRemoval } from "./daily-removal.js";
import type { JudgedBackup } from "./judged-backup.js";
import type { KnownFile } from "./known-file.js";

export class DailyVerdict {
  public readonly staying: readonly JudgedBackup[];
  public readonly removals: readonly DailyRemoval[];

  private constructor(staying: readonly JudgedBackup[], removals: readonly DailyRemoval[]) {
    this.staying = staying;
    this.removals = removals;
  }

  public static decide(judged: readonly JudgedBackup[]): DailyVerdict {
    let staying = judged.filter(t => !t.isReleased);
    for (const backup of staying) {
      const others = staying.filter(t => t !== backup);
      if (!backup.isNeededBeside(others))
        staying = others;
    }
    const removals = judged.filter(t => !staying.includes(t)).map(t => new DailyRemoval(t.known, DailyVerdict.listSurvivors(t, staying)));
    return new DailyVerdict(staying, removals);
  }

  private static listSurvivors(backup: JudgedBackup, staying: readonly JudgedBackup[]): readonly KnownFile[] {
    return backup.isReleased ? [] : staying.filter(t => backup.sharesPieceWith(t)).map(t => t.known);
  }
}
