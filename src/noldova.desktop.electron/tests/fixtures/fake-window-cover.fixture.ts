/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IWindowCover } from "@noldova/desktop.electron";

export class FakeWindowCover implements IWindowCover {
  public readonly calls: string[];

  public constructor(calls: string[] = []) {
    this.calls = calls;
  }

  public show(): void {
    this.calls.push("show");
  }

  public hide(): void {
    this.calls.push("hide");
  }
}
