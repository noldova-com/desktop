/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IPowerSaveHost {
  start(type: "prevent-app-suspension"): number;
  stop(id: number): void;
}
