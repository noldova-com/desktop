/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewPermissionState } from "../interfaces/i-web-view-permission-state.js";

export class WebViewPermissionState implements IWebViewPermissionState {
  public readonly origin: string | null;
  public readonly isControlled: boolean;
  public readonly hasPopUp: boolean;
  public readonly isPressed: boolean;
  public readonly presses: number;
  public readonly relays: number;

  public constructor(origin: string | null, isControlled: boolean, hasPopUp: boolean, isPressed: boolean, presses: number, relays: number) {
    this.origin = origin;
    this.isControlled = isControlled;
    this.hasPopUp = hasPopUp;
    this.isPressed = isPressed;
    this.presses = presses;
    this.relays = relays;
  }
}
