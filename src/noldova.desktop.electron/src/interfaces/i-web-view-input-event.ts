/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IWebViewInputEvent {
  readonly type: string;
  readonly key?: string;
  readonly globalX?: number;
  readonly globalY?: number;
}
