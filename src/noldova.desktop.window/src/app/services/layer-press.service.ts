/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable } from "@angular/core";

import "@noldova/context.core";

@Injectable({ providedIn: "root" })
export class LayerPressService {
  private readonly passed: Map<number, DOMPointReadOnly> = new Map<number, DOMPointReadOnly>();

  public note(button: number, point: DOMPointReadOnly): void {
    this.passed.set(button, point);
  }

  public take(event: MouseEvent): boolean {
    const point = this.passed.get(event.button);
    this.passed.delete(event.button);
    return !Object.isUndefined(point) && Math.abs(point.x - event.clientX) <= 1 && Math.abs(point.y - event.clientY) <= 1;
  }
}
