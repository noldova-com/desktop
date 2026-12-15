/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ProcessRequest } from "@noldova/desktop.runtime";

import type { IBackupCheck } from "../../src/interfaces/i-backup-check.js";
import type { IBackupCheckStarter } from "../../src/interfaces/i-backup-check-starter.js";

export class BackupCheckStarterFixture implements IBackupCheckStarter {
  private readonly start: (moduleId: string, request: ProcessRequest) => Promise<IBackupCheck>;

  public constructor(start: (moduleId: string, request: ProcessRequest) => Promise<IBackupCheck>) {
    this.start = start;
  }

  public startAsync(moduleId: string, request: ProcessRequest): Promise<IBackupCheck> {
    return this.start(moduleId, request);
  }
}
