/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ProcessRequest } from "../models/process-request.js";
import type { IBackupCheck } from "./i-backup-check.js";

export interface IBackupCheckStarter {
  startAsync(moduleId: string, request: ProcessRequest): Promise<IBackupCheck>;
}
