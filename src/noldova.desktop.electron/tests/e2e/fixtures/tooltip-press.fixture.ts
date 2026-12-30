/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type Page, expect } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";
import type { IPoint } from "./off-cursor-placement.ts";
import type { SystemMouse } from "./system-mouse.ts";

export class TooltipPressFixture {
  private static readonly LAYER: string = "desktop-menus";
  private static readonly ITEM: string = "nol-status-bar-item[data-nol-item=\"clock.ticks\"] button";
  private static readonly REACH: number = 12;

  public static readonly LISTEN: string = `(() => {
    globalThis.heardPresses = [];
    for (const type of ["mousedown", "mousemove", "mouseup", "dblclick"])
      document.addEventListener(type, t => heardPresses.push([type, t.isTrusted, t.clientX, t.clientY, t.button, t.buttons, t.detail].join(" ")), true);
    return true;
  })()`;
  public static readonly TAKE: string = "globalThis.heardPresses.splice(0)";

  private readonly mainProcess: MainProcessFixture;
  private readonly mouse: SystemMouse;

  public constructor(mainProcess: MainProcessFixture, mouse: SystemMouse) {
    this.mainProcess = mainProcess;
    this.mouse = mouse;
  }

  public async coverAsync(at: IPoint): Promise<IPoint> {
    const window = this.mainProcess.window;
    const item = window.locator(TooltipPressFixture.ITEM);
    await item.evaluate((t, [x, y]) => {
      t.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:8px;height:20px;min-width:0;padding:0;overflow:hidden;z-index:10`;
    }, [at.x - 24, at.y - 10] as const);
    const places: (IPoint | null)[] = [];
    await expect(async () => {
      await this.mouse.moveAsync({ x: at.x - 60, y: at.y - 60 });
      await expect.poll(() => this.readTooltipAsync(), { timeout: 3000 }).toBeNull();
      await this.mouse.moveAsync({ x: at.x - 20, y: at.y });
      await expect.poll(async () => {
        places.push(await this.readTooltipAsync());
        return places.at(-1);
      }, { timeout: 3000 }).not.toBeNull();
    }).toPass({ timeout: 30000 });
    return places.at(-1) ?? at;
  }

  public static async watchDragAsync(window: Page): Promise<void> {
    await window.evaluate(name => {
      const seen = { layer: false, picture: false };
      Reflect.set(globalThis, "seenDrag", seen);
      const look = (): void => {
        seen.layer ||= Boolean(globalThis.open("", name)?.document.querySelector("nol-docking-guides .nol-drag-label"));
        seen.picture ||= document.querySelector(".nol-web-view-tools img:not([hidden])") !== null;
      };
      const watch = new MutationObserver(look);
      for (const root of [document.body, globalThis.open("", name)?.document.body])
        if (root !== undefined)
          watch.observe(root, { subtree: true, childList: true, attributes: true });
    }, TooltipPressFixture.LAYER);
  }

  public static readDragAsync(window: Page): Promise<unknown> {
    return window.evaluate(() => Reflect.get(globalThis, "seenDrag") as unknown);
  }

  private readTooltipAsync(): Promise<IPoint | null> {
    return this.mainProcess.window.evaluate(([name, reach]) => {
      const tooltip = globalThis.open("", name)?.document.querySelector("nol-tooltip");
      const root = tooltip?.closest("body > *");
      if (!tooltip || !root)
        return null;
      const box = tooltip.getBoundingClientRect();
      const { left, top } = root.getBoundingClientRect();
      return { x: Math.round(box.right - left - reach), y: Math.round(box.top - top + box.height / 2) };
    }, [TooltipPressFixture.LAYER, TooltipPressFixture.REACH] as const);
  }
}
