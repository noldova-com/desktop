/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { KeptProgram } from "./kept-program.js";
import type { ProcessEnding } from "./process-ending.js";
import type { ProcessRecord } from "./process-record.js";

export class HeldProgram {
  public readonly record: ProcessRecord;
  public readonly exitTime: Promise<number>;
  public isEnding: boolean = false;
  public endings: readonly ProcessEnding[] = [];
  public left: Promise<KeptProgram | null> = Promise.resolve(null);

  public constructor(record: ProcessRecord, exitTime: Promise<number>) {
    this.record = record;
    this.exitTime = exitTime;
  }
}
