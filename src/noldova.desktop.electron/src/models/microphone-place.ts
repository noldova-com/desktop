/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { JsonReader } from "@noldova/context.json";

import { Resources } from "../resources.js";

export class MicrophonePlace {
  public readonly x: number;
  public readonly y: number;
  public readonly width: number;
  public readonly height: number;

  public constructor(x: number, y: number, width: number, height: number) {
    this.x = x;
    this.y = y;
    this.width = width;
    this.height = height;
  }

  public static fromJson(value: unknown): MicrophonePlace {
    const json = JsonReader.fromValue(value);
    return new MicrophonePlace(json.readInteger(Resources.xField), json.readInteger(Resources.yField), json.readInteger(Resources.widthField), json.readInteger(Resources.heightField));
  }

  public isSame(other: MicrophonePlace): boolean {
    return this.x === other.x && this.y === other.y && this.width === other.width && this.height === other.height;
  }

  public scaled(factor: number): MicrophonePlace {
    return new MicrophonePlace(this.x * factor, this.y * factor, this.width * factor, this.height * factor);
  }

  public isButtonIn(width: number, height: number): boolean {
    return this.width > 0 && this.height > 0 && this.width <= Resources.microphoneButtonLimit && this.height <= Resources.microphoneButtonLimit
      && this.x >= 0 && this.y >= 0 && this.x + this.width <= width && this.y + this.height <= height;
  }

  public contains(x: number, y: number): boolean {
    return x >= this.x && y >= this.y && x < this.x + this.width && y < this.y + this.height;
  }
}
