/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IModuleSaver {
  saveToTurnOffAsync(moduleIds: ReadonlySet<string>, moduleName: string): Promise<readonly string[]>;
  reportSaveFailed(moduleIds: ReadonlySet<string>, formatFailed: (moduleName: string) => string, text: string): void;
}
