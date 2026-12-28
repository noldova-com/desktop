/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { MainProcessFixture } from "./main-process.fixture.ts";

export class PinchFixture {
  public static async pinchAsync(mainProcess: MainProcessFixture, scaleFactor: number, x: number, y: number): Promise<void> {
    const { window } = mainProcess;
    const place = await window.locator("webview").first().boundingBox();
    if (Object.isNull(place))
      throw new Error("The page has no place in the window.");
    const session = await window.context().newCDPSession(window);
    try {
      await session.send("Input.synthesizePinchGesture", { x: place.x + x, y: place.y + y, scaleFactor, relativeSpeed: 800, gestureSourceType: "mouse" });
    }
    finally {
      await session.detach();
    }
  }
}
