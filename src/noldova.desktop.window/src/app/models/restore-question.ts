/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { WorkToStop } from "@noldova/desktop.protocol";

import { Resources } from "../../resources.js";

export class RestoreQuestion {
  public readonly moduleId: string;
  public readonly displayName: string;
  public readonly backupMadeAt: string;
  public readonly work: readonly string[];
  public readonly workIds: readonly string[];

  public constructor(moduleId: string, displayName: string, backupMadeAt: string, work: readonly string[], workIds: readonly string[]) {
    this.moduleId = moduleId;
    this.displayName = displayName;
    this.backupMadeAt = backupMadeAt;
    this.work = [...work];
    this.workIds = [...workIds];
  }

  public get shown(): readonly string[] {
    return this.work.slice(0, Resources.quitListLimit);
  }

  public get hiddenCount(): number {
    return Math.max(0, this.work.length - Resources.quitListLimit);
  }

  public withWork(work: WorkToStop): RestoreQuestion {
    return new RestoreQuestion(this.moduleId, this.displayName, this.backupMadeAt, work.descriptions, work.ids);
  }
}
