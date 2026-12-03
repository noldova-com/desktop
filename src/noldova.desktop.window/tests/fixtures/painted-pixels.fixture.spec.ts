/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { PixelOutsideShotException } from "../exceptions/pixel-outside-shot.exception";
import { PaintedColor } from "./painted-color";
import { PaintedPixelsFixture } from "./painted-pixels.fixture";

describe("PaintedPixelsFixture", () => {
  const paint = (): HTMLElement => {
    const element = document.body.appendChild(document.createElement("div"));
    element.style.cssText = "position: fixed; inset-block-start: 0; inset-inline-start: 0; inline-size: 40px; block-size: 20px; background: rgb(255 0 0)";
    const start = element.appendChild(document.createElement("div"));
    start.style.cssText = "inline-size: 10px; block-size: 20px; background: rgb(0 0 255)";
    return element;
  };

  it("reads the color painted at a point given in CSS pixels", async () => {
    const element = paint();
    try {
      const pixels = await PaintedPixelsFixture.captureAsync(element);

      expect(PaintedPixelsFixture.distance(pixels.at(5, 10), new PaintedColor(0, 0, 255))).toBeLessThan(8);
      expect(PaintedPixelsFixture.distance(pixels.at(39.5, 19.5), new PaintedColor(255, 0, 0))).toBeLessThan(8);
    }
    finally {
      element.remove();
    }
  });

  it("refuses a point or a pixel outside the shot rather than reading it as black", async () => {
    const element = paint();
    try {
      const pixels = await PaintedPixelsFixture.captureAsync(element);
      const width = Math.round(40 * devicePixelRatio);

      for (const read of [() => pixels.at(-0.5, 10), () => pixels.at(40, 10), () => pixels.at(5, 20), () => pixels.pixel(width, 0), () => pixels.pixel(0.5, 0)])
        expect(read).toThrow(PixelOutsideShotException);
    }
    finally {
      element.remove();
    }
  });
});
