/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IFrameQuery {
  readonly viewAddress: string;
  readonly script: string;
}

export interface IFrameRead {
  readonly address: string;
  readonly value: unknown;
}
