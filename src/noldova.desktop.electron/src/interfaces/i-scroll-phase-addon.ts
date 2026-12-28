/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IScrollPhaseAddon {
  watchScrolls(listener: (phases: number) => void): unknown;
  closeWatch(): unknown;
}
