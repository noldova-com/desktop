/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { LeftProgramEnd } from "../enums/left-program-end.js";

export class LeftProgram {
  private readonly stop: () => Promise<readonly number[]>;
  private stopping: Promise<readonly number[]> | null = null;

  public readonly ended: Promise<LeftProgramEnd>;

  public constructor(ended: Promise<LeftProgramEnd>, stop: () => Promise<readonly number[]>) {
    this.ended = ended;
    this.stop = stop;
  }

  public stopAsync(): Promise<readonly number[]> {
    this.stopping ??= this.stop().finally(() => {
      this.stopping = null;
    });
    return this.stopping;
  }
}
