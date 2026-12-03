/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { page } from "vitest/browser";

import { CanvasContextMissingException } from "../exceptions/canvas-context-missing.exception";
import { PixelOutsideShotException } from "../exceptions/pixel-outside-shot.exception";
import { PaintedColor } from "./painted-color";

export class PaintedPixelsFixture {
  private readonly pixels: ImageData;
  private readonly ratio: number;

  private constructor(pixels: ImageData, ratio: number) {
    this.pixels = pixels;
    this.ratio = ratio;
  }

  public static async captureAsync(element: Element): Promise<PaintedPixelsFixture> {
    const shot = new Image();
    shot.src = `data:image/png;base64,${await page.screenshot({ element, save: false })}`;
    await shot.decode();
    const canvas = document.createElement("canvas");
    canvas.width = shot.width;
    canvas.height = shot.height;
    const context = canvas.getContext("2d");
    if (Object.isNull(context))
      throw new CanvasContextMissingException();
    context.drawImage(shot, 0, 0);
    return new PaintedPixelsFixture(context.getImageData(0, 0, shot.width, shot.height), shot.width / element.getBoundingClientRect().width);
  }

  public at(x: number, y: number): PaintedColor {
    return this.pixel(Math.floor(x * this.ratio), Math.floor(y * this.ratio));
  }

  public pixel(column: number, row: number): PaintedColor {
    if (!Number.isInteger(column) || !Number.isInteger(row) || column < 0 || row < 0 || column >= this.pixels.width || row >= this.pixels.height)
      throw new PixelOutsideShotException(column, row, this.pixels.width, this.pixels.height);
    const bytes = new DataView(this.pixels.data.buffer, this.pixels.data.byteOffset);
    const index = (row * this.pixels.width + column) * 4;
    return new PaintedColor(bytes.getUint8(index), bytes.getUint8(index + 1), bytes.getUint8(index + 2));
  }

  public static distance(first: PaintedColor, second: PaintedColor): number {
    return Math.max(Math.abs(first.red - second.red), Math.abs(first.green - second.green), Math.abs(first.blue - second.blue));
  }
}
