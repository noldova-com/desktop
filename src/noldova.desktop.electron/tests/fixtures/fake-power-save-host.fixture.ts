/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { IPowerSaveHost } from "@noldova/desktop.electron";

export class FakePowerSaveHost implements IPowerSaveHost {
  public readonly steps: string[] = [];
  private next: number = 1;

  public start(type: "prevent-app-suspension"): number {
    const id = this.next++;
    this.steps.push(`start ${type} ${id}`);
    return id;
  }

  public stop(id: number): void {
    this.steps.push(`stop ${id}`);
  }
}
