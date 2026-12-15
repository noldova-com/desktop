/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Readable } from "node:stream";

import type { ProcessExit } from "../models/process-exit.js";

export interface IBackupCheck {
  readonly output: Readable;
  readonly errors: Readable;
  readonly exited: Promise<ProcessExit>;
}
