/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type Page, expect } from "@playwright/test";

import type { IPoint } from "./off-cursor-placement.ts";

export class TitleRowFixture {
  public static async findEmptyPartAsync(window: Page): Promise<IPoint> {
    const parts: (IPoint | null)[] = [];
    await expect.poll(async () => {
      parts.push(await window.evaluate(() => {
        const row = document.querySelector("nol-window-row");
        if (row === null)
          return null;
        const { left, right, top, height } = row.getBoundingClientRect();
        const { paddingLeft, paddingRight } = getComputedStyle(row);
        const [start, end] = [left + Number.parseFloat(paddingLeft), right - Number.parseFloat(paddingRight)];
        const y = Math.round(top + height / 2);
        const isEmpty = (x: number): boolean => {
          for (let element = document.elementFromPoint(x, y); element !== row; element = element.parentElement)
            if (element === null || getComputedStyle(element).getPropertyValue("app-region") === "no-drag")
              return false;
          return true;
        };
        for (let x = Math.round(end) - 12; x > start + 12; x -= 4)
          if ([-12, -6, 0, 6, 12].every(t => isEmpty(x + t)))
            return { x, y };
        return null;
      }));
      return parts.at(-1);
    }, { message: "The title row should have a part that drags the window." }).not.toBeNull();
    return parts.at(-1) ?? { x: 0, y: 0 };
  }
}
