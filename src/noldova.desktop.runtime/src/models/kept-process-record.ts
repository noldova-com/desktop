/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ConsoleHost } from "./console-host.js";
import type { ProcessRecord } from "./process-record.js";

export class KeptProcessRecord {
  public readonly record: ProcessRecord;
  public seen: number;
  public clockOffset: number;
  public consoleHost: ConsoleHost | null = null;
  public isSent: boolean = false;

  public constructor(record: ProcessRecord) {
    this.record = record;
    this.seen = record.seen;
    this.clockOffset = record.clockOffset;
  }
}
