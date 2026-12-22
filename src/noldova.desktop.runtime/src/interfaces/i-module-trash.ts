/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IModuleTrash {
  moveAsync(folder: string, name: string): Promise<void>;
}
