/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { InkMissingException } from "../exceptions/ink-missing.exception";
import { PaintedPixelsFixture } from "./painted-pixels.fixture";

export class InkFixture {
  public static async startAsync(element: Element, later: Element): Promise<number> {
    const pixels = await PaintedPixelsFixture.captureAsync(element);
    const box = element.getBoundingClientRect();
    const part = later.getBoundingClientRect();
    const ratio = devicePixelRatio;
    const originX = Math.floor(box.left * ratio);
    const originY = Math.floor(box.top * ratio);
    const first = Math.ceil(box.left * ratio) - originX;
    const columns = Array.from({ length: Math.max(0, Math.floor(part.left * ratio) - originX - first) }, (_, i) => first + i);
    const rows = Array.from({ length: Math.floor(part.bottom * ratio) - Math.ceil(part.top * ratio) }, (_, i) => Math.ceil(part.top * ratio) - originY + i);
    const difference = (x: number, y: number): number => PaintedPixelsFixture.distance(pixels.pixel(x, y), pixels.pixel(first, y));
    const strongest = Math.max(0, ...columns.flatMap(x => rows.map(y => difference(x, y))));
    const found = columns.find(x => rows.some(y => difference(x, y) > strongest / 2));
    if (Object.isUndefined(found))
      throw new InkMissingException();
    return (originX + found) / ratio;
  }
}
