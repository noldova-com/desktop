/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IWindowOpenBody {
  readonly contentType: string;
  readonly boundary?: string;
  readonly data: readonly { readonly type: string; readonly bytes?: Uint8Array }[];
}
