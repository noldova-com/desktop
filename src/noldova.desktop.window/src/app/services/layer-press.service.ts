/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable } from "@angular/core";

@Injectable({ providedIn: "root" })
export class LayerPressService {
  private readonly passed: Set<number> = new Set<number>();

  public note(button: number): void {
    this.passed.add(button);
  }

  public take(button: number): boolean {
    return this.passed.delete(button);
  }
}
