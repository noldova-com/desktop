/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import "@noldova/context.core";
import type { Locator, Page } from "@playwright/test";

import { ElementNotVisibleException } from "../exceptions/element-not-visible.exception.ts";
import type { IPoint } from "./off-cursor-placement.ts";

export class TabDragFixture {
  public static tab(window: Page, key: string): Locator {
    return window.locator(`nol-tab[data-tab-key="${key}"]`);
  }

  public static groupOf(window: Page, key: string): Locator {
    return window.locator("nol-tab-group").filter({ has: TabDragFixture.tab(window, key) });
  }

  public static tabKeysOf(group: Locator): Promise<readonly (string | null)[]> {
    return group.locator("nol-tab").evaluateAll(tabs => tabs.map(t => t.getAttribute("data-tab-key")));
  }

  public static async boxOfAsync(locator: Locator): Promise<{ readonly x: number; readonly y: number; readonly width: number; readonly height: number }> {
    const box = await locator.boundingBox();
    if (Object.isNull(box))
      throw new ElementNotVisibleException();
    return box;
  }

  public static async centerOfAsync(locator: Locator): Promise<IPoint> {
    const { x, y, width, height } = await TabDragFixture.boxOfAsync(locator);
    return { x: x + width / 2, y: y + height / 2 };
  }

  public static async startAsync(window: Page, key: string): Promise<void> {
    const start = await TabDragFixture.centerOfAsync(TabDragFixture.tab(window, key));
    await window.mouse.move(start.x, start.y);
    await window.mouse.down();
    await window.mouse.move(start.x + 12, start.y + 12, { steps: 3 });
  }

  public static async moveOverAsync(window: Page, target: Locator, offsetX: number = 0): Promise<void> {
    const point = await TabDragFixture.centerOfAsync(target);
    await window.mouse.move(point.x + offsetX, point.y, { steps: 6 });
  }

  public static async dragOntoPlateAsync(window: Page, key: string, groupKey: string, direction: string): Promise<void> {
    await TabDragFixture.startAsync(window, key);
    await TabDragFixture.moveOverAsync(window, TabDragFixture.groupOf(window, groupKey).locator("[role=tabpanel]"));
    await TabDragFixture.moveOverAsync(window, window.locator(`nol-docking-plate [data-direction=${direction}]`));
  }
}
