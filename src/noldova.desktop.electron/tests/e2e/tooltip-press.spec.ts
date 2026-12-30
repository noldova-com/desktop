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

const snap = (press: string, points: readonly IPoint[]): string => {
  const [type, isTrusted, x, y, ...rest] = press.split(" ");
  const point = points.find(t => Math.abs(t.x - Number(x)) <= 1 && Math.abs(t.y - Number(y)) <= 1);
  return [type, isTrusted, point?.x ?? x, point?.y ?? y, ...rest].join(" ");
};

test.describe("a press through a tooltip in the layer above native views", () => {
  test.use({ mainProcessWindowPlacement: true });

  test("goes on whole to the page, to a web page, to another site's frame in it and to the docked tools, with a double-click and a drag, and to nothing else", async ({ mainProcess, systemMouse }) => {
    test.setTimeout(180000);
    const window = mainProcess.window;
    const tools = new DeveloperToolsFixture(mainProcess);
    const tooltip = new TooltipPressFixture(mainProcess, systemMouse);
    await using menus = await WebViewMenuFixture.openAsync(mainProcess, "Open the inspecting page");
    await window.locator("[data-fixture-content=pages-content]").evaluate(t => t.setAttribute("style", "min-height: 24rem"));
    await expect.poll(() => menus.readAsync("innerHeight")).toBeGreaterThan(300);
    const frame = await menus.addFrameAsync(menus.otherOrigin);
    const id = await window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty;
    expect(await tools.dockAsync(id, "Bottom")).toBe(true);
    await tools.waitUntilOpenAsync();
    await expect.poll(() => menus.readAsync("innerHeight > 140 && innerHeight < 300")).toBe(true);
    const list = window.locator("[data-fixture-content=notes-list]");
    const guest = window.locator("webview").first();
    const area = window.locator(".nol-web-view-tools > :last-child");
    const inFrame = { x: 100, y: 55 };
    const beside = await placeAsync(guest, { x: 0, y: 0 });
    const { x: listLeft } = await placeAsync(list, { x: 0, y: 0 });
    const targets = [
      { name: "the page", part: list, at: { x: Math.min(320, beside.x - listLeft - 30), y: 110 }, origin: { x: 0, y: 0 }, readAsync: (script: string): Promise<unknown> => window.evaluate(script) },
      { name: "a web page", part: guest, at: { x: 200, y: 110 }, origin: beside, readAsync: (script: string): Promise<unknown> => menus.readAsync(script) },
      { name: "a frame of another site", part: guest, at: inFrame, origin: beside, readAsync: (script: string): Promise<unknown> => menus.readAsync(script, frame) },
      { name: "the docked tools", part: area, at: { x: 200, y: 16 }, origin: await placeAsync(area, { x: 0, y: 0 }), readAsync: (script: string): Promise<unknown> => tools.readAsync(script) }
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

    const untilAsync = async (name: string, last: string, points: readonly IPoint[], moves: string[] = []): Promise<readonly string[]> => {
      const heard: string[] = [];
      await expect.poll(async () => {
        const presses = (await takeAsync(name)).map(t => snap(t, points));
        moves.push(...presses.filter(t => t.startsWith("mousemove ")));
        heard.push(...presses.filter(t => !t.startsWith("mousemove ")));
        return heard.at(-1);
      }, `the end of a press on ${name}`).toBe(last);
      return heard;
    };

    for (const { name, part, at, origin } of targets) {
      const over = await placeAsync(part, at);
      const start = await tooltip.coverAsync(over);
      const [left, top] = [start.x - origin.x, start.y - origin.y];
      await takeAsync(name);
      await systemMouse.dragAsync(start, { x: -40, y: 10 });
      const moved: string[] = [];
      expect(await untilAsync(name, `mouseup true ${left - 40} ${top + 10} 0 0 -`, [{ x: left, y: top }, { x: left - 40, y: top + 10 }], moved)).toEqual([`mousedown true ${left} ${top} 0 1 1`, `mouseup true ${left - 40} ${top + 10} 0 0 -`]);
      expect(moved.at(-1)).toMatch(new RegExp(`^mousemove true ${left - 40} ${top + 10} \\d+ 1 `, "u"));

      const pressed = await tooltip.coverAsync(over);
      const [x, y] = [pressed.x - origin.x, pressed.y - origin.y];
      await takeAsync(name);
      await systemMouse.pressTwiceAsync(pressed);
      expect(await untilAsync(name, `dblclick true ${x} ${y} 0 0 2`, [{ x, y }])).toEqual([
        `mousedown true ${x} ${y} 0 1 1`, `mouseup true ${x} ${y} 0 0 -`, `mousedown true ${x} ${y} 0 1 2`, `mouseup true ${x} ${y} 0 0 -`, `dblclick true ${x} ${y} 0 0 2`
      ]);
    }
    await mainProcess.checkpointAsync("tooltip-pressed");
  });

  test("shows a tooltip each time the pointer comes to its button and takes it away as the pointer goes to a web page or to the tools docked below or beside it", async ({ mainProcess, systemMouse }) => {
    test.setTimeout(180000);
    const window = mainProcess.window;
    const tools = new DeveloperToolsFixture(mainProcess);
    const tooltip = new TooltipPressFixture(mainProcess, systemMouse);
    await using menus = await WebViewMenuFixture.openAsync(mainProcess, "Open the inspecting page");
    expect(await menus.readAsync("document.title")).toBe("Menus");
    const id = await window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty;
    const guest = window.locator("webview").first();
    const area = window.locator(".nol-web-view-tools > :last-child");
    for (const side of ["Bottom", "Right"] as const) {
      expect(await tools.dockAsync(id, side)).toBe(true);
      await tools.waitUntilOpenAsync();
      const button = await placeAsync(guest, { x: 60, y: 24 });
      await tooltip.placeButtonAsync(button);
      for (const part of [guest, area, guest, area]) {
        await systemMouse.moveAsync(button);
        await expect.poll(() => tooltip.readTooltipAsync(), `a tooltip with the tools at the ${side}`).not.toBeNull();
        await systemMouse.moveAsync(await placeAsync(part, { x: 90, y: 90 }));
        await expect.poll(() => tooltip.readTooltipAsync(), `no tooltip with the tools at the ${side}`).toBeNull();
      }
    }
    await mainProcess.checkpointAsync("tooltip-left");
  });

  test("leaves a tab's drag its own: its guides and label stand in the layer over the docked tools, which stay, and the tab lands on the guide it's dropped on", async ({ mainProcess, systemMouse }) => {
    test.setTimeout(180000);
    const window = mainProcess.window;
    const tools = new DeveloperToolsFixture(mainProcess);
    await using menus = await WebViewMenuFixture.openAsync(mainProcess, "Open the inspecting page");
    expect(await menus.readAsync("document.title")).toBe("Menus");
    const tab = window.locator("nol-tab[data-tab-key=\"view/notes.list\"]");
    const guide = window.locator(".nol-docking-side[data-drop-side=\"Right\"]");
    const from = await placeAsync(tab, { x: 20, y: 10 });
    await window.mouse.move(from.x, from.y);
    await window.mouse.down();
    await window.mouse.move(from.x + 40, from.y + 40, { steps: 4 });
    const to = await placeAsync(guide, { x: 12, y: 12 });
    await window.keyboard.press("Escape");
    await window.mouse.up();
    await expect(guide).toHaveCount(0);
    const id = await window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty;
    expect(await tools.dockAsync(id, "Bottom")).toBe(true);
    await tools.waitUntilOpenAsync();
    await TooltipPressFixture.watchDragAsync(window);

    await systemMouse.dragAsync(from, { x: to.x - from.x, y: to.y - from.y });

    await expect.poll(async () => (await tab.boundingBox())?.x ?? 0).toBeGreaterThan(from.x + 200);
    expect(await TooltipPressFixture.readDragAsync(window)).toEqual({ layer: true, picture: false });
    await expect.poll(async () => (await tools.readBoxAsync())?.isShown).toBe(true);
    await mainProcess.checkpointAsync("tab-dragged-over-tools");
  });
});
