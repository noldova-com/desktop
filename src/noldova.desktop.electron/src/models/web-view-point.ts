/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Rectangle } from "electron";

import "@noldova/context.core";

import type { IWebViewPointerEvent } from "../interfaces/i-web-view-pointer-event.js";
import { Resources } from "../resources.js";

export class WebViewPoint {
  public readonly x: number;
  public readonly y: number;

  public constructor(x: number, y: number) {
    this.x = x;
    this.y = y;
  }

  public static cornerOf(bounds: Rectangle | undefined): WebViewPoint | undefined {
    return Object.isUndefined(bounds) ? undefined : new WebViewPoint(bounds.x, bounds.y);
  }

  public isOnScreenAt(input: IWebViewPointerEvent): boolean {
    return Object.isUndefined(input.globalX) || Object.isUndefined(input.globalY) || this.isNear(input.globalX, input.globalY);
  }

  public isAt(input: IWebViewPointerEvent): boolean {
    return this.isNear(input.x, input.y);
  }

  private isNear(x: number, y: number): boolean {
    return Math.max(Math.abs(x - this.x), Math.abs(y - this.y)) <= Resources.pointTolerance;
  }
}
