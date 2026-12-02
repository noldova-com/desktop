/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ProcessResult } from "../models/processes/process-result.ts";

export interface ILastingTerminalProbe {
  readonly limit: number;
  runAsync(commandArguments: readonly string[]): Promise<ProcessResult>;
  readRuntimeIdAsync(): Promise<number | null>;
  readHostIdAsync(): Promise<number | null>;
  isRunning(processId: number): boolean;
  kill(processId: number): void;
  pauseAsync(): Promise<void>;
  now(): number;
}
