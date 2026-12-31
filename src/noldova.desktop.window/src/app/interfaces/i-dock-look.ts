/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IDockLook {
  readonly extent: number | null;
  readonly top: number | null;
  readonly rows: readonly (number | null)[];
}
