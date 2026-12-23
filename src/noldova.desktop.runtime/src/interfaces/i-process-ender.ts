/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { KeptProgram } from "../models/kept-program.js";
import type { ProcessEnding } from "../models/process-ending.js";
import type { ProcessRecord } from "../models/process-record.js";
import type { RunningProcess } from "../models/running-process.js";

export interface IProcessEnder {
  adopt(processId: number, holdsDescendants: boolean): void;

  claim(record: ProcessRecord): void;

  readExitCodeAsync(processId: number): Promise<number | undefined>;

  stopAsync(running: readonly RunningProcess[], kept: readonly KeptProgram[]): Promise<readonly ProcessEnding[]>;

  endAfterExitAsync(record: ProcessRecord, isClean: boolean, exited: number): Promise<readonly ProcessEnding[] | KeptProgram>;

  followAsync(kept: readonly KeptProgram[]): Promise<readonly ProcessEnding[]>;

  stopKeptAsync(kept: KeptProgram): Promise<readonly ProcessEnding[]>;

  releaseKeptAsync(kept: KeptProgram): Promise<readonly ProcessEnding[] | null>;

  endLeftoversAsync(records: readonly ProcessRecord[]): Promise<readonly ProcessEnding[]>;
}
