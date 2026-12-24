/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type JsonReader } from "@noldova/context.json";

import { Resources } from "../resources.js";

export class WebViewPlace {
  public readonly contentsId: number | null;
  public readonly x: number;
  public readonly y: number;

  public constructor(contentsId: number | null, x: number, y: number) {
    this.contentsId = contentsId;
    this.x = x;
    this.y = y;
  }

  public static read(reader: JsonReader): WebViewPlace {
    return new WebViewPlace(reader.readInteger(Resources.idField), reader.readNumber(Resources.xField), reader.readNumber(Resources.yField));
  }
}
