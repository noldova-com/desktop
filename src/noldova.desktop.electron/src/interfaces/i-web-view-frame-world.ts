/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IWebViewFrameWorld {
  readonly id: string;
  readonly parent: string | null;
  readonly session: string;
  readonly context: number | null;
}
