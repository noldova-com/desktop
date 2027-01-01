/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { TurnOffProblem } from "../models/turn-off-problem.js";

export interface IModuleSaver {
  saveToTurnOffAsync(moduleId: string, moduleIds: ReadonlySet<string>): Promise<readonly TurnOffProblem[]>;
  isUnchangedAsync(moduleId: string): Promise<boolean>;
  release(moduleId: string): void;
  reportSaveFailed(moduleIds: ReadonlySet<string>, formatFailed: (moduleName: string) => string, text: string): void;
}
