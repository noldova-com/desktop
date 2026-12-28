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
  public static async pinchAsync(mainProcess: MainProcessFixture, scaleFactor: number, x: number, y: number, frame: number = 0): Promise<void> {
    const { window } = mainProcess;
    const place = await window.locator("webview").first().boundingBox();
    if (Object.isNull(place))
      throw new Error("The page has no place in the window.");
    const moveAsync = async (transform: string): Promise<void> => {
      await window.evaluate(value => {
        document.documentElement.style.transform = value;
      }, transform);
      await window.screenshot();
    };
    const simulated = await mainProcess.application.evaluate(async ({ screen, webContents }, index) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      const ratio = await guest?.mainFrame.framesInSubtree.filter(Boolean)[index]?.executeJavaScript("devicePixelRatio");
      return Number(ratio) / (guest?.getZoomFactor() ?? 1) / screen.getPrimaryDisplay().scaleFactor;
    }, frame);
    const session = await window.context().newCDPSession(window);
    try {
      await moveAsync(`translate(${-place.x - x}px, ${-place.y - y}px)`);
      await session.send("Input.synthesizePinchGesture", { x: 0, y: 0, scaleFactor: scaleFactor ** simulated, relativeSpeed: 400, gestureSourceType: "mouse" });
    }
    finally {
      await moveAsync(String.empty);
      await session.detach();
    }
  }
}
