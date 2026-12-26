/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWebViewWheelTarget } from "../../src/interfaces/i-web-view-wheel-target.js";

export class FakeWheelTarget implements IWebViewWheelTarget {
  private readonly name: string;
  private readonly told: string[];

  public constructor(name: string, told: string[]) {
    this.name = name;
    this.told = told;
  }

  public holdWheel(isHeld: boolean): void {
    this.told.push(`${this.name} ${isHeld}`);
  }
}
