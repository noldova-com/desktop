/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface ISelectedTab {
  readonly groupId: number;
  readonly tab: string | undefined;
  readonly index: number;
  readonly count: number;
}
