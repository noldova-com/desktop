/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonReader } from "@noldova/context.json";

import { Resources } from "../../resources.js";

export class WindowPoint {
  public readonly x: number;
  public readonly y: number;

  public constructor(x: number, y: number) {
    this.x = Math.round(x);
    this.y = Math.round(y);
  }

  public static from(json: JsonReader): WindowPoint {
    return new WindowPoint(json.readInteger(Resources.xField), json.readInteger(Resources.yField));
  }
}
