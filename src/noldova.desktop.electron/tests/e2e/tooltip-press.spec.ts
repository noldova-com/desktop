/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import type { Locator } from "@playwright/test";

import { ElementNotVisibleException } from "./exceptions/element-not-visible.exception.ts";
import { DeveloperToolsFixture } from "./fixtures/developer-tools.fixture.ts";
import { expect } from "./fixtures/main-process-test.fixture.ts";
import type { IPoint } from "./fixtures/off-cursor-placement.ts";
import { test } from "./fixtures/system-mouse-test.fixture.ts";
import { TooltipPressFixture } from "./fixtures/tooltip-press.fixture.ts";
import { WebViewMenuFixture } from "./fixtures/web-view-menu.fixture.ts";

const placeAsync = async (part: Locator, { x, y }: IPoint): Promise<IPoint> => {
  const box = await part.boundingBox();
  if (Object.isNull(box))
    throw new ElementNotVisibleException();
  return { x: Math.round(box.x + x), y: Math.round(box.y + y) };
};

test.describe("a press through a tooltip in the layer above native views", () => {
  test.use({ mainProcessWindowPlacement: true });

  test("goes on whole to the page, to a web page, to another site's frame in it and to the docked tools, with a double-click and a drag, and to nothing else", async ({ mainProcess, systemMouse }) => {
    test.setTimeout(180000);
    const window = mainProcess.window;
    const tools = new DeveloperToolsFixture(mainProcess);
    const tooltip = new TooltipPressFixture(mainProcess, systemMouse);
    await using menus = await WebViewMenuFixture.openAsync(mainProcess, "Open the inspecting page");
    const frame = await menus.addFrameAsync(menus.otherOrigin);
    const id = await window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty;
    expect(await tools.dockAsync(id, "Bottom")).toBe(true);
    await tools.waitUntilOpenAsync();
    const list = window.locator("[data-fixture-content=notes-list]");
    const guest = window.locator("webview").first();
    const area = window.locator(".nol-web-view-tools > :last-child");
    const inFrame = { x: 100, y: 55 };
    const targets = [
      { name: "the page", part: list, at: { x: 90, y: 90 }, origin: { x: 0, y: 0 }, readAsync: (script: string): Promise<unknown> => window.evaluate(script) },
      { name: "a web page", part: guest, at: { x: 200, y: 110 }, origin: await placeAsync(guest, { x: 0, y: 0 }), readAsync: (script: string): Promise<unknown> => menus.readAsync(script) },
      { name: "a frame of another site", part: guest, at: inFrame, origin: await placeAsync(guest, { x: 0, y: 0 }), readAsync: (script: string): Promise<unknown> => menus.readAsync(script, frame) },
      { name: "the docked tools", part: area, at: { x: 120, y: 120 }, origin: await placeAsync(area, { x: 0, y: 0 }), readAsync: (script: string): Promise<unknown> => tools.readAsync(script) }
    ];
    for (const { readAsync } of targets)
      await readAsync(TooltipPressFixture.LISTEN);
    const takeAsync = async (wanted: string): Promise<readonly string[]> => {
      const heard: string[] = [];
      for (const { name, readAsync } of targets) {
        const presses = (await readAsync(TooltipPressFixture.TAKE) as readonly string[]).filter(t => !t.startsWith("mousemove ") || t.split(" ")[5] !== "0");
        if (name === wanted)
          heard.push(...presses);
        else
          expect(presses, `${name} hears nothing of a press on ${wanted}`).toEqual([]);
      }
      return heard;
    };

    for (const { name, part, at, origin } of targets) {
      const over = await placeAsync(part, at);
      const pressed = await tooltip.coverAsync(over);
      const [x, y] = [pressed.x - origin.x, pressed.y - origin.y];
      await takeAsync(name);
      await systemMouse.pressTwiceAsync(pressed);
      await expect.poll(async () => takeAsync(name), `a double-click on ${name}`).toEqual([
        `mousedown true ${x} ${y} 0 1 1`, `mouseup true ${x} ${y} 0 0 1`, `mousedown true ${x} ${y} 0 1 2`, `mouseup true ${x} ${y} 0 0 2`, `dblclick true ${x} ${y} 0 0 2`
      ]);

      const start = await tooltip.coverAsync(over);
      const [left, top] = [start.x - origin.x, start.y - origin.y];
      await takeAsync(name);
      await systemMouse.dragAsync(start, { x: -40, y: 10 });
      const heard: string[] = [];
      await expect.poll(async () => {
        heard.push(...await takeAsync(name));
        return heard.at(-1);
      }, `a drag on ${name}`).toBe(`mouseup true ${left - 40} ${top + 10} 0 0 1`);
      expect(heard.filter(t => !t.startsWith("mousemove "))).toEqual([`mousedown true ${left} ${top} 0 1 1`, `mouseup true ${left - 40} ${top + 10} 0 0 1`]);
      expect(heard.at(-2)).toMatch(new RegExp(`^mousemove true ${left - 40} ${top + 10} \\d+ 1 `, "u"));
    }
    await mainProcess.checkpointAsync("tooltip-pressed");
  });
});
