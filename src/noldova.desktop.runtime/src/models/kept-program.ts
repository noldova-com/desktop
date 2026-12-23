/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { LeftProgramEnd } from "../enums/left-program-end.js";
import type { ProcessRecord } from "./process-record.js";
import type { ProcessTableEntry } from "./process-table-entry.js";

export class KeptProgram {
  private readonly end: PromiseWithResolvers<LeftProgramEnd> = Promise.withResolvers<LeftProgramEnd>();
  private proven: readonly ProcessTableEntry[];
  private leftIds: readonly number[] = [];

  public readonly record: ProcessRecord;

  public constructor(record: ProcessRecord, members: readonly ProcessTableEntry[]) {
    this.record = record;
    this.proven = [...members];
  }

  public get members(): readonly ProcessTableEntry[] {
    return this.proven;
  }

  public get ended(): Promise<LeftProgramEnd> {
    return this.end.promise;
  }

  public get left(): readonly number[] {
    return this.leftIds;
  }

  public prove(members: readonly ProcessTableEntry[]): void {
    this.proven = [...members];
  }

  public finish(end: LeftProgramEnd, left: readonly number[]): void {
    this.leftIds = [...left];
    this.end.resolve(end);
  }
}
