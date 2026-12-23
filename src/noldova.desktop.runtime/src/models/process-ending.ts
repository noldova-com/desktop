/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { PseudoTerminalStopOutcome } from "../enums/pseudo-terminal-stop-outcome.js";
import type { ProcessRecord } from "./process-record.js";

export class ProcessEnding {
  public readonly record: ProcessRecord;
  public readonly forced: readonly number[];
  public readonly remaining: readonly number[];
  public readonly left: readonly number[];
  public readonly failure: unknown;
  public readonly jobFailure: unknown;

  public constructor(record: ProcessRecord, forced: readonly number[] = [], remaining: readonly number[] = [], left: readonly number[] = [], failure?: unknown, jobFailure?: unknown) {
    this.record = record;
    this.forced = [...forced];
    this.remaining = [...remaining];
    this.left = [...left];
    this.failure = failure;
    this.jobFailure = jobFailure;
  }

  public static outcomeOf(endings: readonly ProcessEnding[]): PseudoTerminalStopOutcome {
    if (endings.length === 0 || endings.some(t => t.isUnsure))
      return PseudoTerminalStopOutcome.MayStillRun;
    return endings.some(t => t.forced.length > 0) ? PseudoTerminalStopOutcome.Forced : PseudoTerminalStopOutcome.Ended;
  }

  public get isUnended(): boolean {
    return !Object.isUndefined(this.failure) || this.remaining.includes(this.record.processId);
  }

  private get isUnsure(): boolean {
    return !Object.isUndefined(this.failure) || !Object.isUndefined(this.jobFailure) || this.remaining.length > 0 || this.left.length > 0;
  }
}
