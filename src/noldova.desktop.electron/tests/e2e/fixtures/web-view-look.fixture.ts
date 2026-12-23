/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { Page } from "@playwright/test";

import { ElementNotVisibleException } from "../exceptions/element-not-visible.exception.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";

export class WebViewLookFixture {
  public static async colorAsync(mainProcess: MainProcessFixture): Promise<readonly number[]> {
    const box = await mainProcess.window.locator("[data-fixture-content=pages-content]").boundingBox();
    if (Object.isNull(box))
      throw new ElementNotVisibleException();
    const shot = await mainProcess.window.screenshot({ clip: { x: box.x + box.width / 2, y: box.y + box.height / 2, width: 4, height: 4 } });
    return mainProcess.application.evaluate(({ nativeImage }, image) => {
      const [blue = 0, green = 0, red = 0] = nativeImage.createFromBuffer(Buffer.from(image, "base64")).toBitmap();
      return [red, green, blue];
    }, shot.toString("base64"));
  }

  public static isSeenAsync(window: Page, view: string | null): Promise<boolean> {
    return window.evaluate(id => [...document.querySelectorAll("webview")].some(t => id !== null
      && t.getAttribute("webpreferences")?.endsWith(`:${id}`) === true
      && t.checkVisibility({ opacityProperty: true, visibilityProperty: true })), view);
  }
}
