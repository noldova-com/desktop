/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ProcessResult } from "../models/processes/process-result.ts";
import type { StartedProcess } from "../services/processes/started-process.ts";

export interface IBackgroundProgramProbe {
  readonly polls: number;
  readonly limit: number;
  startAsync(programArguments: readonly string[]): Promise<StartedProcess>;
  runAsync(programArguments: readonly string[], environment?: NodeJS.ProcessEnv): Promise<ProcessResult>;
  readTailAsync(): Promise<string>;
  findAddonFailureAsync(): Promise<string | undefined>;
  pauseAsync(): Promise<void>;
}
