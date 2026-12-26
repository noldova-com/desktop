/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IWebViewSwipeMove {
  readonly sideways: number;
  readonly down: number;
  readonly at: number;
  readonly isFree: boolean;
  readonly isNew: boolean;
}
