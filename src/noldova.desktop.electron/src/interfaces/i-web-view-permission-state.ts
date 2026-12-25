/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IWebViewPermissionState {
  readonly origin: string | null;
  readonly isControlled: boolean;
  readonly hasPopUp: boolean;
  readonly isPressed: boolean;
  readonly presses: number;
  readonly relays: number;
}
