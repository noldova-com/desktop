/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Point, WebContents } from "electron";

import type { ILayerPressTarget } from "../interfaces/i-layer-press-target.js";
import type { IWebViewMouseEvent } from "../interfaces/i-web-view-mouse-event.js";

export class ElectronLayerPressTarget implements ILayerPressTarget {
  private readonly page: WebContents;
  private readonly origin: Point;

  public constructor(page: WebContents, origin: Point) {
    this.page = page;
    this.origin = origin;
  }

  public focus(): void {
    if (!this.page.isDestroyed())
      this.page.focus();
  }

  public sendMouse(event: IWebViewMouseEvent): void {
    if (!this.page.isDestroyed())
      this.page.sendInputEvent({ ...event, x: event.x - this.origin.x, y: event.y - this.origin.y, modifiers: [...event.modifiers] });
  }
}
