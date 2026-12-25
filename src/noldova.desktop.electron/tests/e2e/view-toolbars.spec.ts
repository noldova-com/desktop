/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { ViewToolbarsFixture } from "./fixtures/view-toolbars.fixture.ts";

test.use({ mainProcessDataFiles: { "modules/notes/board": String.empty } });

test.describe("view toolbar bands", () => {
  test("a view's toolbars stand in its own band with the window band's look, and stay out of the window's band and its Toolbars menu", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await expect(ViewToolbarsFixture.bandOf(window, ViewToolbarsFixture.viewBand)).toBeVisible();

    await expect.poll(() => ViewToolbarsFixture.arrangementOf(window, ViewToolbarsFixture.viewBand)).toEqual([["notes.boardMain", "notes.boardMore"]]);
    await expect.poll(() => ViewToolbarsFixture.arrangementOf(window, ViewToolbarsFixture.windowBand)).toEqual([["notes.main"], ["notes.second"]]);
    expect(await ViewToolbarsFixture.lookOfAsync(window, ViewToolbarsFixture.viewBand)).toEqual(await ViewToolbarsFixture.lookOfAsync(window, ViewToolbarsFixture.windowBand));

    const menu = await ViewToolbarsFixture.toolbarsMenuAsync(window, ViewToolbarsFixture.windowBand);
    await expect(menu.getByRole("menuitemcheckbox", { name: "Board" })).toHaveCount(0);
    await window.keyboard.press("Escape");
    const own = await ViewToolbarsFixture.toolbarsMenuAsync(window, ViewToolbarsFixture.viewBand);
    await expect(own.getByRole("menuitemcheckbox")).toHaveCount(2);
    await expect(own.getByRole("menuitemcheckbox", { name: "Board" })).toHaveCount(1);
    await expect(own.getByRole("menuitemcheckbox", { name: "More" })).toHaveCount(1);
    await window.keyboard.press("Escape");
    await mainProcess.checkpointAsync("view-toolbars-own-band");
  });

  test("a view's toolbar dragged by its grip moves within its band's row and to a new row, and hides and shows from the band's menu, a shown one standing where it was declared", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const row = window.locator(`${ViewToolbarsFixture.viewBand} .nol-toolbar-row`).first();

    await ViewToolbarsFixture.dragAsync(window, ViewToolbarsFixture.viewBand, "notes.boardMore", row, t => t.x + 8, t => t.y + t.height / 2);
    await expect(window.locator(".nol-toolbar-drop")).toHaveCount(1);
    const line = await window.evaluate(selector => {
      const drop = document.querySelector(".nol-toolbar-drop")?.getBoundingClientRect();
      const band = document.querySelector(selector)?.getBoundingClientRect();
      return drop === undefined || band === undefined ? false : drop.top >= band.top && drop.bottom <= band.bottom;
    }, `${ViewToolbarsFixture.viewBand} .nol-toolbar-band`);
    expect(line).toBe(true);
    await ViewToolbarsFixture.dropAsync(window);
    await expect.poll(() => ViewToolbarsFixture.arrangementOf(window, ViewToolbarsFixture.viewBand)).toEqual([["notes.boardMore", "notes.boardMain"]]);

    await ViewToolbarsFixture.dragAsync(window, ViewToolbarsFixture.viewBand, "notes.boardMain", row, t => t.x + 20, t => t.y + 2);
    await expect(window.locator(".nol-drop-line-row")).toBeVisible();
    await ViewToolbarsFixture.dropAsync(window);
    await expect.poll(() => ViewToolbarsFixture.arrangementOf(window, ViewToolbarsFixture.viewBand)).toEqual([["notes.boardMain"], ["notes.boardMore"]]);
    const rows = await window.locator(`${ViewToolbarsFixture.viewBand} .nol-toolbar-row`).evaluateAll(t => t.map(u => u.getBoundingClientRect().top));
    expect((rows[1] ?? 0) - (rows[0] ?? 0)).toBeGreaterThan(0);

    await ViewToolbarsFixture.setShownAsync(window, ViewToolbarsFixture.viewBand, "More", false);
    await expect.poll(() => ViewToolbarsFixture.arrangementOf(window, ViewToolbarsFixture.viewBand)).toEqual([["notes.boardMain"]]);
    await ViewToolbarsFixture.setShownAsync(window, ViewToolbarsFixture.viewBand, "More", true);
    await expect.poll(() => ViewToolbarsFixture.arrangementOf(window, ViewToolbarsFixture.viewBand)).toEqual([["notes.boardMain", "notes.boardMore"]]);
    await expect.poll(() => ViewToolbarsFixture.arrangementOf(window, ViewToolbarsFixture.windowBand)).toEqual([["notes.main"], ["notes.second"]]);
  });

  test("a view's band whose toolbars are all hidden shows one again from its tab's menu", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const group = window.locator("nol-tab-group", { has: window.locator("[data-fixture-content='notes-board']") });

    await ViewToolbarsFixture.setShownAsync(window, ViewToolbarsFixture.viewBand, "More", false);
    await ViewToolbarsFixture.setShownAsync(window, ViewToolbarsFixture.viewBand, "Board", false);
    await expect(ViewToolbarsFixture.bandOf(window, ViewToolbarsFixture.viewBand)).toHaveCount(0);
    await group.locator(".nol-tab-group-menu").click();
    const menu = window.locator(".cdk-overlay-container nol-menu[data-place=\"desktop.tab\"]");
    await expect(menu.getByRole("menuitemcheckbox")).toHaveCount(2);
    await expect(menu.getByRole("menuitemcheckbox", { name: "Board" })).toHaveAttribute("aria-checked", "false");
    await menu.getByRole("menuitemcheckbox", { name: "Board" }).click();

    await expect.poll(() => ViewToolbarsFixture.arrangementOf(window, ViewToolbarsFixture.viewBand)).toEqual([["notes.boardMain"]]);
    await expect.poll(() => ViewToolbarsFixture.arrangementOf(window, ViewToolbarsFixture.windowBand)).toEqual([["notes.main"], ["notes.second"]]);
  });

  test("the window's band and a view's band drag apart, and a toolbar never leaves its band", async ({ mainProcess }) => {
    const window = mainProcess.window;

    await ViewToolbarsFixture.dragAsync(window, ViewToolbarsFixture.windowBand, "notes.second", window.locator(`${ViewToolbarsFixture.windowBand} .nol-toolbar-row`).first(), t => t.x + t.width - 40, t => t.y + t.height / 2);
    await ViewToolbarsFixture.dropAsync(window);
    await expect.poll(() => ViewToolbarsFixture.arrangementOf(window, ViewToolbarsFixture.windowBand)).toEqual([["notes.main", "notes.second"]]);
    await expect.poll(() => ViewToolbarsFixture.arrangementOf(window, ViewToolbarsFixture.viewBand)).toEqual([["notes.boardMain", "notes.boardMore"]]);

    await ViewToolbarsFixture.dragAsync(window, ViewToolbarsFixture.viewBand, "notes.boardMain", window.locator(`${ViewToolbarsFixture.windowBand} .nol-toolbar-row`).first(), t => t.x + 20, t => t.y + t.height / 2);
    await expect(window.locator(".nol-toolbar-drop")).toHaveCount(0);
    await ViewToolbarsFixture.dropAsync(window);
    await expect.poll(() => ViewToolbarsFixture.arrangementOf(window, ViewToolbarsFixture.windowBand)).toEqual([["notes.main", "notes.second"]]);
    await expect.poll(() => ViewToolbarsFixture.arrangementOf(window, ViewToolbarsFixture.viewBand)).toEqual([["notes.boardMain", "notes.boardMore"]]);

    await ViewToolbarsFixture.dragAsync(window, ViewToolbarsFixture.windowBand, "notes.main", window.locator(`${ViewToolbarsFixture.viewBand} .nol-toolbar-row`).first(), t => t.x + 20, t => t.y + t.height / 2);
    await expect(window.locator(".nol-toolbar-drop")).toHaveCount(0);
    await ViewToolbarsFixture.dropAsync(window);
    await expect.poll(() => ViewToolbarsFixture.arrangementOf(window, ViewToolbarsFixture.viewBand)).toEqual([["notes.boardMain", "notes.boardMore"]]);
  });

  test("a view's band keeps its arrangement across a reopen, and Reset the layout returns the declared one", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await ViewToolbarsFixture.setShownAsync(window, ViewToolbarsFixture.viewBand, "Board", false);
    await expect.poll(() => ViewToolbarsFixture.arrangementOf(window, ViewToolbarsFixture.viewBand)).toEqual([["notes.boardMore"]]);

    await mainProcess.reopenAsync();

    await expect.poll(() => ViewToolbarsFixture.arrangementOf(mainProcess.window, ViewToolbarsFixture.viewBand)).toEqual([["notes.boardMore"]]);
    await expect.poll(() => ViewToolbarsFixture.arrangementOf(mainProcess.window, ViewToolbarsFixture.windowBand)).toEqual([["notes.main"], ["notes.second"]]);
    await CommandSearchFixture.searchAsync(mainProcess.window, "Reset the layout");
    await mainProcess.window.keyboard.press("Enter");
    await expect.poll(() => ViewToolbarsFixture.arrangementOf(mainProcess.window, ViewToolbarsFixture.viewBand)).toEqual([["notes.boardMain", "notes.boardMore"]]);
  });

  test("Escape on a control of a view's band, reached with Shift+Tab, gives the focus back where it was in the view", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const field = window.getByRole("textbox", { name: "Board filter" });

    await ViewToolbarsFixture.enterBandAsync(window, field);
    await expect(window.locator(".cdk-overlay-container nol-tooltip")).toHaveCount(1);
    await window.keyboard.press("Escape");

    await expect(field).toBeFocused();
    await expect(window.locator(".cdk-overlay-container nol-tooltip")).toHaveCount(0);
  });

  test("Escape in a menu opened from a control of a view's band closes the menu and keeps the focus in the band, and the next Escape leaves the band", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const field = window.getByRole("textbox", { name: "Board filter" });
    await ViewToolbarsFixture.enterBandAsync(window, field);

    await window.keyboard.press("Shift+F10");
    await expect(window.locator(".cdk-overlay-container nol-menu")).toHaveCount(1);
    await window.keyboard.press("Escape");
    await expect(window.locator(".cdk-overlay-container nol-menu")).toHaveCount(0);
    await expect.poll(() => ViewToolbarsFixture.isInBandAsync(window)).toBe(true);
    await window.keyboard.press("Escape");

    await expect(field).toBeFocused();
  });

  test("an Escape right after the one that closes a menu opened from a control of a view's band leaves the band, before the band is drawn again", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const field = window.getByRole("textbox", { name: "Board filter" });
    await ViewToolbarsFixture.enterBandAsync(window, field);
    await window.keyboard.press("Shift+F10");
    await expect(window.locator(".cdk-overlay-container nol-menu")).toHaveCount(1);
    await expect(window.locator("nol-view-toolbar-band [aria-expanded=\"true\"]")).toHaveCount(1);

    const between = await window.evaluate(() => {
      const press = (): void => {
        (document.activeElement ?? document.body).dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", keyCode: 27, bubbles: true, cancelable: true }));
      };
      press();
      const shown = [document.activeElement?.closest("nol-view-toolbar-band") !== null, document.activeElement?.getAttribute("aria-expanded")];
      press();
      return shown;
    });

    expect(between).toEqual([true, "true"]);
    await expect(field).toBeFocused();
    await expect(window.locator(".cdk-overlay-container nol-menu")).toHaveCount(0);
  });
});
