/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type {} from "@vitest/browser-playwright";
import { cdp, userEvent } from "vitest/browser";

export class PointerFixture {
  private static readonly OUTSIDE: number = -1;

  public static async leavePageAsync(): Promise<void> {
    await cdp().send("Input.dispatchMouseEvent", { type: "mouseMoved", x: PointerFixture.OUTSIDE, y: PointerFixture.OUTSIDE });
  }

  public static async moveToAsync(x: number, y: number): Promise<void> {
    const spot = document.body.appendChild(document.createElement("div"));
    spot.style.cssText = `position: fixed; left: ${x - 1}px; top: ${y - 1}px; width: 2px; height: 2px;`;
    try {
      await userEvent.hover(spot);
    }
    finally {
      spot.remove();
    }
  }
}
