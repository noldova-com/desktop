/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type Locator, type Page, expect } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";
import { TabDragFixture } from "./tab-drag.fixture.ts";

export class DockYieldFixture {
  public static readonly notes: string = "view/notes.list";
  public static readonly clock: string = "view/clock.face";
  public static readonly collapsed: RegExp = /nol-dock-collapsed/;

  public static dock(window: Page, side: "Left" | "Right"): Locator {
    return window.locator(`nol-dock[data-side=${side}]`);
  }

  public static middle(window: Page): Locator {
    return window.locator("nol-tab-group[data-group='0']");
  }

  public static async widthAsync(locator: Locator): Promise<number> {
    return (await locator.boundingBox())?.width ?? 0;
  }

  public static async remAsync(window: Page): Promise<number> {
    return await window.evaluate(() => parseFloat(getComputedStyle(document.documentElement).fontSize));
  }

  public static async workspaceRemAsync(window: Page): Promise<number> {
    return await window.evaluate(() => (document.querySelector("nol-workspace")?.getBoundingClientRect().width ?? 0) / parseFloat(getComputedStyle(document.documentElement).fontSize));
  }

  public static async workspaceOffsetAsync(window: Page): Promise<number> {
    return await window.evaluate(() => innerWidth - (document.querySelector("nol-workspace")?.getBoundingClientRect().width ?? 0));
  }

  public static viewportWidth(rems: number, rem: number, offset: number): number {
    return Math.round(rems * rem + offset);
  }

  public static async expectWidthAsync(locator: Locator, width: number): Promise<void> {
    await expect.poll(async () => Math.abs(await DockYieldFixture.widthAsync(locator) - width)).toBeLessThan(1);
  }

  public static async settleAsync(window: Page, locators: readonly Locator[]): Promise<void> {
    await expect.poll(async () => {
      const before = await Promise.all(locators.map(t => DockYieldFixture.widthAsync(t)));
      await window.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
      const after = await Promise.all(locators.map(t => DockYieldFixture.widthAsync(t)));
      return after.every((t, index) => Math.abs(t - (before[index] ?? Number.NaN)) < 1);
    }, { message: "the docks and the middle keep their widths over two frames" }).toBe(true);
  }

  public static async expectNoSidewaysScrollAsync(window: Page): Promise<void> {
    expect(await window.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(await window.evaluate(() => [...document.querySelectorAll("nol-workspace")].every(t => t.scrollWidth <= t.clientWidth))).toBe(true);
  }

  public static async dragSashAsync(window: Page, side: "left" | "right", distance: number): Promise<void> {
    const grip = await TabDragFixture.centerOfAsync(window.getByRole("separator", { name: `Resize the ${side} dock` }));
    await window.mouse.move(grip.x, grip.y);
    await window.mouse.down();
    await window.mouse.move(grip.x + distance, grip.y, { steps: 8 });
    await window.mouse.up();
  }

  public static async captureAsync(mainProcess: MainProcessFixture, mode: "light" | "dark"): Promise<void> {
    const window = mainProcess.window;
    const rem = await DockYieldFixture.remAsync(window);
    await mainProcess.useViewportAsync(1920, 1080);
    await expect(DockYieldFixture.dock(window, "Right")).not.toHaveClass(DockYieldFixture.collapsed);
    await mainProcess.checkpointAsync(`docks-default-${mode}`);
    await mainProcess.useViewportAsync(1000, 600);
    await DockYieldFixture.expectWidthAsync(TabDragFixture.groupOf(window, DockYieldFixture.clock), 10 * rem);
    await mainProcess.checkpointAsync(`docks-1000x600-${mode}`);
    await mainProcess.useViewportAsync(640, 480);
    await expect(DockYieldFixture.dock(window, "Left")).toHaveClass(DockYieldFixture.collapsed);
    await mainProcess.checkpointAsync(`docks-minimum-${mode}`);
  }
}
