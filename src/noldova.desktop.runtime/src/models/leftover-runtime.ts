/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { UpdateProcess } from "@noldova/desktop.protocol";

export class LeftoverRuntime {
  public readonly process: UpdateProcess;
  public readonly program: string;

  public constructor(process: UpdateProcess, program: string) {
    this.process = process;
    this.program = program;
  }

  public isSame(other: LeftoverRuntime): boolean {
    return this.process.processId === other.process.processId && this.process.earliest === other.process.earliest && this.process.latest === other.process.latest &&
      this.program === other.program;
  }
}
