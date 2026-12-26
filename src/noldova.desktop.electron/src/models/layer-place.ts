/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Rectangle } from "electron";

import { JsonReader } from "@noldova/context.json";

import { Resources } from "../resources.js";

export class LayerPlace {
  public readonly bounds: Rectangle;
  public readonly hasKeyboard: boolean;

  public constructor(bounds: Rectangle, hasKeyboard: boolean) {
    this.bounds = bounds;
    this.hasKeyboard = hasKeyboard;
  }

  public static fromJson(value: unknown): LayerPlace {
    const json = JsonReader.fromValue(value);
    const bounds: Rectangle = {
      x: json.readInteger(Resources.xField),
      y: json.readInteger(Resources.yField),
      width: json.readInteger(Resources.widthField),
      height: json.readInteger(Resources.heightField)
    };
    return new LayerPlace(bounds, json.readBoolean(Resources.hasKeyboardField));
  }
}
