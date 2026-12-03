/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type Locator, type Page, expect } from "@playwright/test";

import { BandLook } from "./band-look.ts";
import { Box } from "./box.ts";

export class ViewToolbarsFixture {
  public static readonly windowBand: string = "nol-toolbar-band:not(nol-view-toolbar-band nol-toolbar-band)";
  public static readonly viewBand: string = "nol-view-toolbar-band nol-toolbar-band";

  public static bandOf(window: Page, host: string): Locator {
    return window.locator(`${host} .nol-toolbar-band`);
  }

  public static arrangementOf(window: Page, host: string): Promise<readonly (readonly (string | undefined)[])[]> {
    return window.locator(`${host} .nol-toolbar-row`).evaluateAll(rows => rows.map(row => [...row.querySelectorAll<HTMLElement>("nol-toolbar")].map(t => t.dataset["toolbar"])));
  }

  public static async lookOfAsync(window: Page, host: string): Promise<BandLook> {
    const row = await ViewToolbarsFixture.partBoxAsync(window, host, ".nol-toolbar-row");
    const item = await ViewToolbarsFixture.partBoxAsync(window, host, ".nol-toolbar-item");
    const grip = await ViewToolbarsFixture.partBoxAsync(window, host, ".nol-toolbar-grip");
    return new BandLook(row.height, item.height, item.width, grip.width);
  }

  public static async toolbarsMenuAsync(window: Page, host: string): Promise<Locator> {
    await ViewToolbarsFixture.bandOf(window, host).click({ button: "right", position: { x: 2, y: 2 } });
    const menu = window.locator(".cdk-overlay-container nol-menu[data-place=\"desktop.toolbars\"]");
    await expect(menu).toBeVisible();
    return menu;
  }

  public static async setShownAsync(window: Page, host: string, title: string, isShown: boolean): Promise<void> {
    const menu = await ViewToolbarsFixture.toolbarsMenuAsync(window, host);
    await expect(menu.getByRole("menuitemcheckbox", { name: title })).toHaveAttribute("aria-checked", String(!isShown));
    await menu.getByRole("menuitemcheckbox", { name: title }).click();
    await expect(window.locator(".cdk-overlay-container nol-menu")).toHaveCount(0);
  }

  public static async dragAsync(window: Page, host: string, name: string, to: Locator, x: (box: Box) => number, y: (box: Box) => number): Promise<void> {
    await window.mouse.move(600, 600);
    await expect(window.locator(".cdk-overlay-container nol-tooltip")).toHaveCount(0);
    const grip = await window.locator(`${host} nol-toolbar[data-toolbar="${name}"] .nol-toolbar-grip`).boundingBox();
    const target = await to.boundingBox();
    if (Object.isNull(grip) || Object.isNull(target))
      throw new Error(`No grip for ${name} or no target.`);
    const box = new Box(target.x, target.y, target.width, target.height);
    await window.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
    await window.mouse.down();
    await window.mouse.move(grip.x + grip.width / 2 + 12, grip.y + grip.height / 2 + 12, { steps: 3 });
    await window.mouse.move(x(box), y(box), { steps: 8 });
  }

  public static async dropAsync(window: Page): Promise<void> {
    await window.mouse.up();
    await expect(window.locator(".nol-toolbar-drop")).toHaveCount(0);
  }

  public static isInBandAsync(window: Page): Promise<boolean> {
    return window.evaluate(() => document.activeElement?.closest("nol-view-toolbar-band") !== null);
  }

  public static async enterBandAsync(window: Page, field: Locator): Promise<void> {
    await window.locator("nol-tab[data-tab-key=\"view/notes.board\"]").focus();
    for (let presses = 0; presses < 12 && !await field.evaluate(t => t === document.activeElement); presses++)
      await window.keyboard.press("Tab");
    await expect(field).toBeFocused();
    await window.keyboard.press("Shift+Tab");
    await expect.poll(() => ViewToolbarsFixture.isInBandAsync(window)).toBe(true);
  }

  private static async partBoxAsync(window: Page, host: string, part: string): Promise<Box> {
    const box = await window.locator(`${host} ${part}`).first().boundingBox();
    if (Object.isNull(box))
      throw new Error(`${part} in ${host} has no box, as it is hidden`);
    return new Box(box.x, box.y, box.width, box.height);
  }
}
