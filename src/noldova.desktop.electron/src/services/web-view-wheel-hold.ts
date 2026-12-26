/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWebViewInput } from "../interfaces/i-web-view-input.js";
import type { IWebViewWheelTarget } from "../interfaces/i-web-view-wheel-target.js";
import { Resources } from "../resources.js";

export class WebViewWheelHold {
  private view: IWebViewWheelTarget | null = null;
  private isHeld: boolean = false;

  public noteKey(input: IWebViewInput): void {
    this.hold(input.key === Resources.metaKeyName ? input.type !== Resources.keyUpType : input.meta);
  }

  public forgetKeys(): void {
    this.hold(false);
  }

  public noteMouse(view: IWebViewWheelTarget): void {
    if (view === this.view)
      return;
    if (this.isHeld)
      this.view?.holdWheel(false);
    this.view = view;
    if (this.isHeld)
      view.holdWheel(true);
  }

  private hold(isHeld: boolean): void {
    if (isHeld === this.isHeld)
      return;
    this.isHeld = isHeld;
    this.view?.holdWheel(isHeld);
  }
}
