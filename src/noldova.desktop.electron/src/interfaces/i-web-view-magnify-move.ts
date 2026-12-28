/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IWebViewMagnifyMove {
  readonly turn: number;
  readonly scale: number | null;
  readonly x: number;
  readonly y: number;
  readonly isNew: boolean;
  readonly isInner: boolean;
  readonly session: string;
  readonly context: number;
}
