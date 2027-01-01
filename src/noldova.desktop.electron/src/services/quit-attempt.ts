/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../resources.js";
import type { OpenWindow } from "./open-window.js";

export class QuitAttempt {
  private readonly listWindows: () => readonly OpenWindow[];
  private isEnded: boolean = false;

  public constructor(listWindows: () => readonly OpenWindow[]) {
    this.listWindows = listWindows;
  }

  public async askLastTextsAsync(limit: number): Promise<void> {
    let due = this.listWindows();
    for (let round = 0; round < Resources.lastTextRounds && due.length > 0 && !this.isEnded; round++) {
      await Promise.all(due.map(t => t.coordinator.askLastTextAsync(limit)));
      due = this.listWindows().filter(t => t.coordinator.isLastTextDue);
    }
  }

  public end(): void {
    this.isEnded = true;
    for (const window of this.listWindows())
      window.coordinator.endAttempt();
  }
}
