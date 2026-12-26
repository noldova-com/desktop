/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable } from "@angular/core";

@Injectable({ providedIn: "root" })
export class AutomaticFocusService {
  private isRunningValue: boolean = false;

  public get isRunning(): boolean {
    return this.isRunningValue;
  }

  public run<T>(move: () => T): T {
    this.isRunningValue = true;
    try {
      return move();
    }
    finally {
      this.isRunningValue = false;
    }
  }
}
