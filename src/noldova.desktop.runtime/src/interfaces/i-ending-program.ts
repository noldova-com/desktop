/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

export interface IEndingProgram {
  readonly pid: number;
  readonly exitCode?: number | string | null | undefined;
  readonly stderr: Pick<Writable, "write">;

  getActiveResourcesInfo(): string[];

  exit(): unknown;

  kill(processId: number, signal: NodeJS.Signals): unknown;
}
