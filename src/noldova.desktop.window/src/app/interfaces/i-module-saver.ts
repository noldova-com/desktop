/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { TurnOffProblem } from "../models/turn-off-problem.js";

export interface IModuleSaver {
  startTurnOffAsync(moduleIds: ReadonlySet<string>): Promise<boolean>;
  saveToTurnOffAsync(moduleId: string, moduleIds: ReadonlySet<string>): Promise<readonly TurnOffProblem[]>;
  commitTurnOffAsync(): Promise<boolean>;
  endTurnOff(isOff: boolean): void;
  reportSaveFailed(moduleIds: ReadonlySet<string>, formatFailed: (moduleName: string) => string, text: string): void;
}
