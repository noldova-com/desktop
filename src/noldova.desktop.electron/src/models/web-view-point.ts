/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import { Resources } from "../resources.js";

export class WebViewPoint {
  private readonly x: number;
  private readonly y: number;

  public constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
  }

  public isAt(input: IWebViewPointerEvent): boolean {
    return Math.max(Math.abs(input.x - this.x), Math.abs(input.y - this.y)) <= Resources.pointTolerance;
  }
}
