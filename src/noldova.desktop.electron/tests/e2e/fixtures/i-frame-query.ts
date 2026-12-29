/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IFrameQuery {
  readonly view: number | string;
  readonly frame: number | string | null;
  readonly script: string;
  readonly allowsFailure: boolean;
}
