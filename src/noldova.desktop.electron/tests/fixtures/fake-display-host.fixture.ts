/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Point, Rectangle } from "electron";

import type { IDisplayHost } from "@noldova/desktop.electron";

export class FakeDisplayHost implements IDisplayHost {
  public workAreas: Rectangle[] = [{ x: 0, y: 0, width: 1920, height: 1040 }];

  public primaryWorkArea: Rectangle = { x: 0, y: 0, width: 1920, height: 1040 };

  public cursor: Point = { x: 0, y: 0 };

  public getCursorScreenPoint(): Point {
    return { ...this.cursor };
  }

  public getAllDisplays(): readonly { readonly workArea: Rectangle }[] {
    return this.workAreas.map(t => ({ workArea: t }));
  }

  public getPrimaryDisplay(): { readonly workArea: Rectangle } {
    return { workArea: this.primaryWorkArea };
  }
}
