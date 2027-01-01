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
import { WebViewMenuFixture } from "./fixtures/web-view-menu.fixture.ts";

const HEARD: string = `(() => {
  globalThis.heardPointer = [];
  for (const type of ["pointermove", "pointerdown", "pointerup"])
    document.addEventListener(type, t => heardPointer.push(t.type), true);
  return true;
})()`;

const RECORD_EDGE: string = `(() => {
  const read = () => {
    const ground = document.querySelector(".nol-dock-over[data-over=Left] .nol-dock-over-ground");
    const group = document.querySelector("nol-tab-group[data-side=Left]");
    globalThis.edges.push(Math.round((ground ?? group ?? document.querySelector("nol-dock[data-side=Left] .nol-dock-strip")).getBoundingClientRect().right));
    requestAnimationFrame(read);
  };
  globalThis.edges = [];
  read();
})()`;

const boxAsync = async (part: Locator): Promise<{ readonly x: number; readonly y: number; readonly width: number; readonly height: number }> => {
  const box = await part.boundingBox();
  if (Object.isNull(box))
    throw new ElementNotVisibleException();
  return box;
};

const middleAsync = async (part: Locator): Promise<IPoint> => {
  const { x, y, width, height } = await boxAsync(part);
  return { x: Math.round(x + width / 2), y: Math.round(y + height / 2) };
};

test.describe("a dock with Auto-hide", () => {
  test.use({ mainProcessWindowPlacement: true });

  test("lies over a web page that hears nothing under it and keeps its size, closes on a press in the page, and is kept after a restart", async ({ mainProcess, systemMouse }) => {
    const window = mainProcess.window;
    const dock = window.locator("nol-tab-group[data-side=Left]");
    const over = window.locator("nol-tab-group[data-side=Left][data-over]");
    const page = window.locator("webview").first();
    const strip = window.locator("nol-dock[data-side=Left] .nol-dock-strip-view").first();
    await mainProcess.useWindowAsync(921, 648);
    await using menus = await WebViewMenuFixture.openAsync(mainProcess);
    const shown = (await boxAsync(dock)).width;
    await window.getByRole("separator", { name: "Resize the left dock" }).press("ArrowLeft");
    await expect.poll(async () => (await boxAsync(dock)).width).toBeCloseTo(shown - 8, 0);
    const size = (await boxAsync(dock)).width;
    const inside = await middleAsync(page);

    await window.evaluate(RECORD_EDGE);
    for (const isOn of [true, false, true]) {
      if (isOn)
        await dock.getByRole("tab").first().click({ button: "right" });
      else
        await strip.click({ button: "right" });
      await window.evaluate("void globalThis.edges.splice(0)");
      await window.locator(".cdk-overlay-container").getByRole("menuitemcheckbox", { name: "Auto-hide" }).click();
      await expect(dock).toHaveCount(isOn ? 0 : 1);
      await expect(over).toHaveCount(0);
      await expect.poll(() => window.evaluate<number>("globalThis.edges.length")).toBeGreaterThan(12);
      const edges = await window.evaluate<readonly number[]>("globalThis.edges");
      const width = Math.max(...edges);
      expect(width, edges.join(" ")).toBeGreaterThan(size - 2);
      const slid = isOn ? edges : edges.toReversed();
      const start = slid.findIndex(t => t < width - 1);
      expect(slid.slice(start).filter((t, index, all) => index > 0 && t > (all[index - 1] ?? 0) + 1 && t > width / 4), edges.join(" ")).toEqual([]);
    }
    await systemMouse.pressAsync(inside);
    const wide = await boxAsync(page);

    await systemMouse.pressAsync(await middleAsync(strip));
    await expect(over).toHaveCount(1);
    await expect.poll(() => over.evaluate(t => t.getAnimations({ subtree: true }).length)).toBe(0);
    expect(await boxAsync(page)).toEqual(wide);
    expect((await boxAsync(over)).width).toBeCloseTo(size, 0);
    const covered = await boxAsync(over);
    expect(covered.x + covered.width).toBeGreaterThan(wide.x + 50);
    expect(await menus.readAsync(HEARD)).toBe(true);
    const shared = { x: Math.round(covered.x + covered.width - 20), y: Math.round(wide.y + 14) };
    await systemMouse.pressAsync(shared);
    await systemMouse.moveAsync({ x: shared.x - 10, y: shared.y - 10 });
    expect(await menus.readAsync("globalThis.heardPointer.length")).toBe(0);
    await expect(over).toHaveCount(1);
    await mainProcess.checkpointAsync("auto-hide-over-page");

    await systemMouse.pressAsync({ x: Math.round(wide.x + wide.width - 20), y: shared.y });
    await expect(over).toHaveCount(0);
    await expect.poll(() => menus.readAsync("globalThis.heardPointer.includes('pointerdown')")).toBe(true);
    expect(await boxAsync(page)).toEqual(wide);
    expect(await menus.readAsync(HEARD)).toBe(true);
    await systemMouse.pressAsync(shared);
    await expect.poll(() => menus.readAsync("globalThis.heardPointer.includes('pointerdown')")).toBe(true);

    await systemMouse.pressAsync(await middleAsync(strip));
    await expect(over).toHaveCount(1);
    for (const [name, count] of [["Hide the left dock", 0], ["Show the left dock", 1], ["Hide the left dock", 0]] as const) {
      await systemMouse.pressAsync(await middleAsync(window.getByRole("button", { name, exact: true }).first()));
      await expect(window.getByRole("button", { name: count === 0 ? "Show the left dock" : "Hide the left dock", exact: true }).first()).toBeVisible();
      await expect(over).toHaveCount(count);
    }

    await mainProcess.restartAsync();
    const again = mainProcess.window;
    await expect(again.locator("nol-dock[data-side=Left] .nol-dock-strip-view").first()).toBeVisible();
    await expect(again.locator("nol-tab-group[data-side=Left]")).toHaveCount(0);
    await again.locator("nol-dock[data-side=Left] .nol-dock-strip-view").first().click();
    await expect(again.locator("nol-tab-group[data-side=Left][data-over]")).toHaveCount(1);
  });

  test("shows in front of docked developer tools, which stay live and stand still beside it, and closes on a press in them", async ({ mainProcess, systemMouse }) => {
    const window = mainProcess.window;
    const tools = new DeveloperToolsFixture(mainProcess);
    const dock = window.locator("nol-tab-group[data-side=Left]");
    const over = window.locator("nol-tab-group[data-side=Left][data-over]");
    const strip = window.locator("nol-dock[data-side=Left] .nol-dock-strip-view").first();
    await mainProcess.useWindowAsync(921, 648);
    await using menus = await WebViewMenuFixture.openAsync(mainProcess, "Open the inspecting page");
    expect(await menus.readAsync("document.title")).toBe("Menus");
    await dock.getByRole("tab").first().click({ button: "right" });
    await window.locator(".cdk-overlay-container").getByRole("menuitemcheckbox", { name: "Auto-hide" }).click();
    await expect(dock).toHaveCount(0);
    const id = await window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty;
    expect(await tools.dockAsync(id, "Bottom")).toBe(true);
    await tools.waitUntilOpenAsync();
    const area = await boxAsync(window.locator(".nol-web-view-tools > :last-child"));
    const readShownAsync = async (): Promise<readonly number[]> => {
      const box = await tools.readBoxAsync();
      return box === null ? [] : [box.x, box.x + box.width, box.y, box.y + box.height];
    };
    const whole = await readShownAsync();
    const [start = 0, end = 0, top = 0, bottom = 0] = whole;
    const still = await tools.readLayoutAsync();
    expect(still.slice(0, 2)).toEqual([end - start, bottom - top]);

    await systemMouse.pressAsync(await middleAsync(strip));
    await expect(over).toHaveCount(1);
    await expect.poll(async () => {
      const grip = await boxAsync(window.locator(".nol-dock-sash-slid"));
      const [left, ...rest] = await readShownAsync();
      return [left === Math.ceil(grip.x + grip.width), (left ?? 0) > area.x + 50, ...rest];
    }).toEqual([true, true, ...whole.slice(1)]);
    expect(await tools.readLayoutAsync()).toEqual(still);
    expect(await boxAsync(window.locator(".nol-web-view-tools > :last-child"))).toEqual(area);
    await mainProcess.checkpointAsync("auto-hide-over-tools");

    await systemMouse.pressAsync({ x: Math.round(area.x + area.width - 40), y: Math.round(area.y + area.height - 20) });
    await expect(over).toHaveCount(0);
    await expect.poll(readShownAsync).toEqual(whole);
    await expect.poll(() => tools.readLayoutAsync()).toEqual(still);
  });
});
