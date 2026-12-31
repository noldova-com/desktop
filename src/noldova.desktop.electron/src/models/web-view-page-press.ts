/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { JsonReader } from "@noldova/context.json";

import { Resources } from "../resources.js";

export class WebViewPagePress {
  public readonly id: string;
  public readonly age: number;

  public constructor(id: string, age: number) {
    this.id = id;
    this.age = age;
  }

  public static fromJson(value: unknown): WebViewPagePress {
    const reader = JsonReader.fromValue(value);
    return new WebViewPagePress(reader.readString(Resources.idField), reader.readNumber(Resources.ageField));
  }
}
