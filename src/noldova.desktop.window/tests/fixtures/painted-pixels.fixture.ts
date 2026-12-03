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

  public at(x: number, y: number): readonly number[] {
    const column = Math.min(this.pixels.width - 1, Math.floor(x * this.ratio));
    const row = Math.min(this.pixels.height - 1, Math.floor(y * this.ratio));
    const index = (row * this.pixels.width + column) * 4;
    return [0, 1, 2].map(t => this.pixels.data[index + t] ?? 0);
  }

  public static distance(first: readonly number[], second: readonly number[]): number {
    return Math.max(...first.map((t, i) => Math.abs(t - (second[i] ?? 0))));
  }
}
