/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { NpmStall } from "./npm-stall.ts";
import type { ProcessResult } from "./process-result.ts";

export class NpmAttempt {
  public readonly result: ProcessResult;
  public readonly logs: string;
  private readonly log: string;

  public constructor(result: ProcessResult, logs: string, log: string) {
    this.result = result;
    this.logs = logs;
    this.log = log;
  }

  public get isRetriable(): boolean {
    return !this.result.isSuccessful && NpmStall.isRetriable(this.log);
  }
}
