/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IWebViewWheelTurn {
  readonly down: number;
  readonly notches: number;
  readonly ratio: number;
  readonly time: number;
  readonly busy: number;
  readonly isLate: boolean;
  readonly isNew: boolean;
}
