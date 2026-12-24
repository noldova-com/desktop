/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */


import { Fake } from "@noldova/desktop.protocol/testing";

import type { IModuleDailyBackup } from "../../interfaces/i-module-daily-backup.js";

export class FakeModuleDailyBackup extends Fake<IModuleDailyBackup> implements IModuleDailyBackup {
  private readonly changed: Set<() => void> = new Set<() => void>();

  public readonly turn: IModuleDailyBackup["turn"] = (...args) => this.tell("turn", args, this.answers.turn);
  public readonly repairWith: IModuleDailyBackup["repairWith"] = (...args) => this.tell("repairWith", args, this.answers.repairWith);
  public readonly readStatusAsync: IModuleDailyBackup["readStatusAsync"] = (...args) => this.respondAsync("readStatusAsync", args, this.answers.readStatusAsync);
  public readonly letGoAsync: IModuleDailyBackup["letGoAsync"] = (...args) => this.respondAsync("letGoAsync", args, this.answers.letGoAsync);
  public readonly onChanged: IModuleDailyBackup["onChanged"] = listener => this.listen("onChanged", [listener], this.changed, listener);

  public raiseChanged(): void {
    this.raiseLive(this.changed, t => t());
  }
}
