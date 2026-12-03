/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { DockYieldFixture } from "./fixtures/dock-yield.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { TabDragFixture } from "./fixtures/tab-drag.fixture.ts";
import { WindowModeFixture } from "./fixtures/window-mode.fixture.ts";

test.describe("docks giving way", () => {
  test.beforeEach(async ({ mainProcess }) => {
    await expect(TabDragFixture.tab(mainProcess.window, DockYieldFixture.notes)).toBeVisible();
  });

  test("the side docks shrink to their minimums and then collapse, right first, before the document narrows, and reopen past a margin as the window widens", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const rem = await DockYieldFixture.remAsync(window);
    const offset = await DockYieldFixture.workspaceOffsetAsync(window);

    await mainProcess.useViewportAsync(1000, 600);
    await DockYieldFixture.expectWidthAsync(TabDragFixture.groupOf(window, DockYieldFixture.clock), 10 * rem);
    await DockYieldFixture.expectWidthAsync(TabDragFixture.groupOf(window, DockYieldFixture.notes), (await DockYieldFixture.workspaceRemAsync(window) - 41) * rem);
    await DockYieldFixture.expectWidthAsync(DockYieldFixture.middle(window), 30 * rem);

    await mainProcess.useViewportAsync(DockYieldFixture.viewportWidth(50, rem, offset), 600);
    await expect(DockYieldFixture.dock(window, "Right")).toHaveClass(DockYieldFixture.collapsed);
    await expect(DockYieldFixture.dock(window, "Left")).not.toHaveClass(DockYieldFixture.collapsed);
    await DockYieldFixture.expectWidthAsync(DockYieldFixture.middle(window), 30 * rem);

    await mainProcess.useViewportAsync(640, 480);
    await expect(DockYieldFixture.dock(window, "Left")).toHaveClass(DockYieldFixture.collapsed);
    expect(await DockYieldFixture.widthAsync(DockYieldFixture.middle(window))).toBeGreaterThanOrEqual(30 * rem - 1);
    await DockYieldFixture.expectNoSidewaysScrollAsync(window);

    await mainProcess.useViewportAsync(DockYieldFixture.viewportWidth(52, rem, offset), 600);
    await expect(DockYieldFixture.dock(window, "Left")).not.toHaveClass(DockYieldFixture.collapsed);
    await expect(DockYieldFixture.dock(window, "Right")).toHaveClass(DockYieldFixture.collapsed);
    await mainProcess.useViewportAsync(DockYieldFixture.viewportWidth(53.5, rem, offset), 600);
    await expect(DockYieldFixture.dock(window, "Right")).not.toHaveClass(DockYieldFixture.collapsed);
    await mainProcess.useViewportAsync(1000, 600);
    const left = (await DockYieldFixture.workspaceRemAsync(window) - 41) * rem;
    await DockYieldFixture.expectWidthAsync(TabDragFixture.groupOf(window, DockYieldFixture.notes), left);
    await DockYieldFixture.expectNoSidewaysScrollAsync(window);

    await DockYieldFixture.dragSashAsync(window, "right", -rem);
    await DockYieldFixture.expectWidthAsync(TabDragFixture.groupOf(window, DockYieldFixture.clock), 11 * rem);
    await DockYieldFixture.expectWidthAsync(DockYieldFixture.middle(window), 29 * rem);
    await DockYieldFixture.expectWidthAsync(TabDragFixture.groupOf(window, DockYieldFixture.notes), left);
  });

  test("the person's own dock width comes back as the window widens, and a dock the person hid stays hidden", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const left = TabDragFixture.groupOf(window, DockYieldFixture.notes);
    const chosen = 26 * await DockYieldFixture.remAsync(window) + 80;
    await mainProcess.useViewportAsync(1920, 1080);
    await DockYieldFixture.expectWidthAsync(left, chosen - 80);
    await DockYieldFixture.dragSashAsync(window, "left", 80);
    await DockYieldFixture.expectWidthAsync(left, chosen);
    await window.keyboard.press("ControlOrMeta+Alt+KeyB");
    await expect(DockYieldFixture.dock(window, "Right")).toHaveClass(DockYieldFixture.collapsed);

    await mainProcess.useViewportAsync(640, 480);
    await expect(DockYieldFixture.dock(window, "Left")).toHaveClass(DockYieldFixture.collapsed);
    await mainProcess.useViewportAsync(1920, 1080);

    await DockYieldFixture.expectWidthAsync(left, chosen);
    await expect(DockYieldFixture.dock(window, "Right")).toHaveClass(DockYieldFixture.collapsed);
  });

  test("a dock the narrow window closed opens from its strip or its key and stays open while the window resizes, also beside a dock the person hid", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await mainProcess.useViewportAsync(640, 480);
    await expect(DockYieldFixture.dock(window, "Left")).toHaveClass(DockYieldFixture.collapsed);

    await DockYieldFixture.dock(window, "Left").locator(".nol-dock-strip-view").first().click();

    await expect(DockYieldFixture.dock(window, "Left")).not.toHaveClass(DockYieldFixture.collapsed);
    await expect(DockYieldFixture.dock(window, "Right")).toHaveClass(DockYieldFixture.collapsed);
    await expect(DockYieldFixture.dock(window, "Left").locator("nol-sash")).toBeVisible();
    await DockYieldFixture.expectNoSidewaysScrollAsync(window);

    await window.keyboard.press("ControlOrMeta+Alt+KeyB");
    await expect(DockYieldFixture.dock(window, "Right")).not.toHaveClass(DockYieldFixture.collapsed);
    await expect(DockYieldFixture.dock(window, "Left")).toHaveClass(DockYieldFixture.collapsed);
    await window.keyboard.press("ControlOrMeta+Alt+KeyB");
    await expect(DockYieldFixture.dock(window, "Right")).toHaveClass(DockYieldFixture.collapsed);
    await expect(DockYieldFixture.dock(window, "Left")).toHaveClass(DockYieldFixture.collapsed);

    await DockYieldFixture.dock(window, "Left").locator(".nol-dock-strip-view").first().click();
    await expect(DockYieldFixture.dock(window, "Left")).not.toHaveClass(DockYieldFixture.collapsed);
    await mainProcess.useViewportAsync(641, 480);
    await mainProcess.useViewportAsync(640, 480);

    await expect(DockYieldFixture.dock(window, "Left")).not.toHaveClass(DockYieldFixture.collapsed);
    await expect(DockYieldFixture.dock(window, "Left").locator("nol-sash")).toBeVisible();
  });

  test("when a narrower window closes the dock that holds the focus, neither the focus nor a tooltip goes to that dock's strip", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await mainProcess.useViewportAsync(1000, 600);
    await TabDragFixture.tab(window, DockYieldFixture.notes).click();
    await expect(window.locator(`[data-tab-content="${DockYieldFixture.notes}"] :focus`)).toHaveCount(1);

    await mainProcess.useViewportAsync(640, 480);

    await expect(DockYieldFixture.dock(window, "Left")).toHaveClass(DockYieldFixture.collapsed);
    await expect(DockYieldFixture.dock(window, "Left").locator(":focus")).toHaveCount(0);
    await expect(window.locator(".cdk-overlay-container nol-tooltip")).toHaveCount(0);
  });

  test("a dragged dock stops at the document's own minimum, the docks give way to the middle the drag left, also after a restart, and a drag back past 30rem widens the middle without moving the other dock", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const rem = await DockYieldFixture.remAsync(window);
    await mainProcess.useViewportAsync(1920, 1080);

    await DockYieldFixture.dragSashAsync(window, "left", 1900 - (await TabDragFixture.centerOfAsync(window.getByRole("separator", { name: "Resize the left dock" }))).x);
    await DockYieldFixture.expectWidthAsync(DockYieldFixture.middle(window), 13.75 * rem);
    await DockYieldFixture.dragSashAsync(window, "left", (await DockYieldFixture.widthAsync(DockYieldFixture.middle(window))) - 20 * rem);
    await DockYieldFixture.expectWidthAsync(DockYieldFixture.middle(window), 20 * rem);

    await mainProcess.useViewportAsync(1000, 600);
    await DockYieldFixture.expectWidthAsync(DockYieldFixture.middle(window), 20 * rem);
    await DockYieldFixture.expectWidthAsync(TabDragFixture.groupOf(window, DockYieldFixture.clock), 10 * rem);
    await mainProcess.reopenAsync();
    const reopened = mainProcess.window;
    await mainProcess.useViewportAsync(1000, 600);
    await DockYieldFixture.expectWidthAsync(DockYieldFixture.middle(reopened), 20 * rem);

    await DockYieldFixture.dragSashAsync(reopened, "left", -15 * rem);
    await DockYieldFixture.expectWidthAsync(DockYieldFixture.middle(reopened), 35 * rem);
    await DockYieldFixture.expectWidthAsync(TabDragFixture.groupOf(reopened, DockYieldFixture.clock), 10 * rem);
  });

  test("the docks give way the same way in light and in dark", async ({ mainProcess }) => {
    await DockYieldFixture.captureAsync(mainProcess, "light");
    await WindowModeFixture.setAsync(mainProcess.window, "Dark");
    await DockYieldFixture.captureAsync(mainProcess, "dark");
  });
});

test.describe("docks giving way to a wide document", () => {
  const note = "document/notes.note/1";
  const wide = "document/notes.wide/board";

  test.use({ mainProcessDataFiles: { "modules/notes/wide": String.empty } });

  test.beforeEach(async ({ mainProcess }) => {
    await expect(TabDragFixture.tab(mainProcess.window, wide)).toBeVisible();
  });

  test("a document that declares 60rem gets at least 60rem in a 1440 by 900 window while it is in front, and the docks come back when a document without it is", async ({ mainProcess }) => {
    const window = mainProcess.window;
    const rem = await DockYieldFixture.remAsync(window);
    await mainProcess.useViewportAsync(1440, 900);
    await TabDragFixture.tab(window, note).click();
    await expect(TabDragFixture.tab(window, note)).toHaveAttribute("aria-selected", "true");
    await DockYieldFixture.settleAsync(window, [TabDragFixture.groupOf(window, DockYieldFixture.notes), TabDragFixture.groupOf(window, DockYieldFixture.clock), DockYieldFixture.middle(window)]);
    const leftBefore = await DockYieldFixture.widthAsync(TabDragFixture.groupOf(window, DockYieldFixture.notes));
    const rightBefore = await DockYieldFixture.widthAsync(TabDragFixture.groupOf(window, DockYieldFixture.clock));
    const middleBefore = await DockYieldFixture.widthAsync(DockYieldFixture.middle(window));
    expect(middleBefore).toBeLessThan(60 * rem);

    await TabDragFixture.tab(window, wide).click();

    await expect.poll(async () => await DockYieldFixture.widthAsync(DockYieldFixture.middle(window))).toBeGreaterThanOrEqual(60 * rem - 1);
    await expect(DockYieldFixture.dock(window, "Left")).not.toHaveClass(DockYieldFixture.collapsed);
    await expect(DockYieldFixture.dock(window, "Right")).not.toHaveClass(DockYieldFixture.collapsed);
    await DockYieldFixture.expectNoSidewaysScrollAsync(window);

    await TabDragFixture.tab(window, note).click();

    await DockYieldFixture.expectWidthAsync(TabDragFixture.groupOf(window, DockYieldFixture.notes), leftBefore);
    await DockYieldFixture.expectWidthAsync(TabDragFixture.groupOf(window, DockYieldFixture.clock), rightBefore);
    await DockYieldFixture.expectWidthAsync(DockYieldFixture.middle(window), middleBefore);
  });

  test("a dock the person opens from its strip stays open while the wide document is in front, and a dock the person hid stays hidden as it comes and goes", async ({ mainProcess }) => {
    const window = mainProcess.window;
    await mainProcess.useViewportAsync(1100, 700);
    await TabDragFixture.tab(window, note).click();
    await expect(DockYieldFixture.dock(window, "Right")).not.toHaveClass(DockYieldFixture.collapsed);
    await window.keyboard.press("ControlOrMeta+Alt+KeyB");
    await expect(DockYieldFixture.dock(window, "Right")).toHaveClass(DockYieldFixture.collapsed);
    await TabDragFixture.tab(window, wide).click();
    await expect(DockYieldFixture.dock(window, "Left")).toHaveClass(DockYieldFixture.collapsed);

    await DockYieldFixture.dock(window, "Left").locator(".nol-dock-strip-view").first().click();
    await expect(DockYieldFixture.dock(window, "Left")).not.toHaveClass(DockYieldFixture.collapsed);
    await TabDragFixture.tab(window, note).click();
    await TabDragFixture.tab(window, wide).click();

    await expect(DockYieldFixture.dock(window, "Left")).not.toHaveClass(DockYieldFixture.collapsed);
    await expect(DockYieldFixture.dock(window, "Right")).toHaveClass(DockYieldFixture.collapsed);
    await DockYieldFixture.expectNoSidewaysScrollAsync(window);
  });
});
