/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { HelpMenuFixture } from "./fixtures/help-menu.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";

test.describe("Help on Windows and Linux", () => {
  test.skip(process.platform === "darwin", "macOS shows Help in its own menu bar.");

  test("with updates off, Help in the window row holds Open log folder, Copy details, then About, which opens Settings on it, and no Check for updates", async ({ mainProcess }) => {
    const window = mainProcess.window;
    expect((await PageBridgeFixture.evaluateAsync(window, t => t.readUpdate())).kind).toBe("Off");

    const help = await HelpMenuFixture.openInWindowAsync(window);
    await HelpMenuFixture.expectRowsAsync(help, [/Open log folder$/, /Copy details$/, String.empty, /About Noldova Desktop Sample$/]);
    await mainProcess.checkpointAsync("help-menu");
    await help.locator("button[nol-menu-item]").last().click();
    await expect(help).toHaveCount(0);
    await expect(window.getByRole("region", { name: "About Noldova Desktop Sample" })).toBeVisible();
  });
});

test.describe("Help on macOS", () => {
  test.skip(process.platform !== "darwin", "Windows and Linux show Help in the window row.");

  test("with updates off, the native Help menu holds Open log folder, then Copy details, and the application menu has no Check for updates", async ({ mainProcess }) => {
    expect((await PageBridgeFixture.evaluateAsync(mainProcess.window, t => t.readUpdate())).kind).toBe("Off");

    await expect.poll(() => HelpMenuFixture.readNativeHelpAsync(mainProcess.application)).toEqual(["Open log folder", "Copy details"]);
    expect(await HelpMenuFixture.readNativeApplicationAsync(mainProcess.application)).not.toContain("Check for updates");
  });
});

test.describe("About in the macOS application menu", () => {
  test.skip(process.platform !== "darwin", "Windows and Linux show About in Help.");

  test("opens the app's About page in the open window, also when that window is minimized or hidden", async ({ mainProcess }) => {
    const { application, window } = mainProcess;
    const about = window.getByRole("region", { name: "About Noldova Desktop Sample" });
    await expect(window.locator("nol-window")).toBeVisible();
    const corner = await application.evaluate(({ BrowserWindow, screen }) => {
      const { x, y } = screen.getPrimaryDisplay().workArea;
      BrowserWindow.getAllWindows()[0]?.setPosition(x, y);
      return { x, y };
    });
    await expect.poll(async () => (await mainProcess.readAllBoundsAsync()).map(t => ({ x: t.x, y: t.y }))).toEqual([corner]);
    const place = await mainProcess.readAllBoundsAsync();

    await HelpMenuFixture.clickNativeAboutAsync(application);
    await HelpMenuFixture.expectAboutInFrontAsync(application, window);
    await mainProcess.checkpointAsync("about-from-the-application-menu");
    await window.keyboard.press("ControlOrMeta+W");
    await expect(about).toHaveCount(0);

    await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.minimize());
    await expect.poll(() => application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isMinimized())).toBe(true);
    await HelpMenuFixture.clickNativeAboutAsync(application);
    await HelpMenuFixture.expectAboutInFrontAsync(application, window);
    await window.keyboard.press("ControlOrMeta+W");
    await expect(about).toHaveCount(0);

    await application.evaluate(({ app }) => app.hide());
    await expect.poll(() => application.evaluate(({ app }) => app.isHidden())).toBe(true);
    await HelpMenuFixture.clickNativeAboutAsync(application);
    await expect(about).toBeVisible();
    await expect.poll(() => application.evaluate(({ app, BrowserWindow }) => [app.isHidden(), BrowserWindow.getAllWindows()[0]?.isVisible()]))
      .toEqual([false, true]);
    test.info().annotations.push({
      type: "limit",
      description: "A test's click doesn't make a hidden app the active one, so this case checks that the window shows again, not that it has the focus."
    });
    expect(await mainProcess.readAllBoundsAsync()).toEqual(place);
    await mainProcess.closeWindowsBesideAsync([]);
  });

  test("opens the app's About page in a window in full screen, which stays in full screen", async ({ mainProcess }) => {
    const { application, window } = mainProcess;
    await expect(window.locator("nol-window")).toBeVisible();
    await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setFullScreen(true));
    await expect.poll(() => application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isFullScreen()), { timeout: 10_000 }).toBe(true);

    await HelpMenuFixture.clickNativeAboutAsync(application);

    await HelpMenuFixture.expectAboutInFrontAsync(application, window);
    expect(await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().map(t => t.isFullScreen()))).toEqual([true]);
    await application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.setFullScreen(false));
    await expect.poll(() => application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.isFullScreen()), { timeout: 10_000 }).toBe(false);
    await mainProcess.closeWindowsBesideAsync([]);
  });

  test("opens the app's About page in the window used last of several, and in a new window when none is open", async ({ mainProcess }) => {
    const { application, window } = mainProcess;
    await expect(window.locator("nol-window")).toBeVisible();
    const kept = await mainProcess.readWindowIdsAsync();
    const added = application.waitForEvent("window");
    await window.keyboard.press("ControlOrMeta+Shift+N");
    const second = await added;
    await expect(second.locator("nol-window")).toBeVisible();
    await expect.poll(async () => (await application.browserWindow(second)).evaluate(t => t.isFocused())).toBe(true);

    await HelpMenuFixture.clickNativeAboutAsync(application);
    await HelpMenuFixture.expectAboutInFrontAsync(application, second);
    await expect(window.getByRole("region", { name: "About Noldova Desktop Sample" })).toHaveCount(0);
    await mainProcess.closeWindowsBesideAsync(kept);

    await mainProcess.closeWindowsBesideAsync([]);
    const opened = application.waitForEvent("window");
    await HelpMenuFixture.clickNativeAboutAsync(application);
    await HelpMenuFixture.expectAboutInFrontAsync(application, await opened);
    expect((await mainProcess.readWindowIdsAsync()).length).toBe(1);
    await mainProcess.closeWindowsBesideAsync([]);
  });
});
