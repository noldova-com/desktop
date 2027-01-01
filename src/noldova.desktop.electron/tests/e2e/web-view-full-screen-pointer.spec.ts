/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { test } from "./fixtures/system-mouse-test.fixture.ts";
import { SystemPointerFixture } from "./fixtures/system-pointer.fixture.ts";
import { WebViewVideoFixture } from "./fixtures/web-view-video.fixture.ts";

const PLAYER = `(() => {
  const player = document.createElement("div");
  document.body.append(player);
  globalThis.enter = () => player.requestFullscreen();
  return player;
})()`;

test.describe("the system's pointer", () => {
  test.use({ mainProcessWindowPlacement: true });

  test("shows the second key wait above a full-screen page and stays there on a miss", async ({ mainProcess }, testInfo) => {
    await using videos = await WebViewVideoFixture.openAsync(mainProcess);
    const window = mainProcess.window;
    await videos.enlargeAsync();
    await videos.playLargeAsync(PLAYER);
    await PageBridgeFixture.evaluateAsync(window, t => t.request("desktop.setSetting", { name: "desktop.keyBindings", value: { "notes.newNote": "Mod+E D" } }));
    await videos.openByPressAsync();
    const hint = window.locator(".nol-shortcut-hint");
    const page = window.locator("webview").first();
    const before = await page.boundingBox();
    const pressAsync = (key: string): Promise<void> => mainProcess.application.evaluate(({ webContents }, keyCode) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      if (guest === undefined)
        throw new Error("The full-screen page is missing.");
      for (const type of ["keyDown", "keyUp"] as const)
        guest.sendInputEvent({ type, keyCode, modifiers: keyCode === "E" ? [process.platform === "darwin" ? "meta" : "control"] : [] });
    }, key);
    await pressAsync("E");
    await expect(hint).toBeVisible();
    expect(await page.boundingBox()).toEqual(before);
    await testInfo.attach("waiting-full-screen", { body: await window.screenshot(), contentType: "image/png" });
    await pressAsync("X");
    await expect(hint).toBeHidden();
    expect(await window.evaluate(() => document.fullscreenElement !== null)).toBe(true);
    await videos.leaveFullScreenAsync();
  });

  for (const isByEscape of [true, false])
    test(`reaches a page in full screen, and the page and the window after ${isByEscape ? "Escape" : "the page"} ended it, each of three times`, async ({ mainProcess, systemMouse }) => {
      await using videos = await WebViewVideoFixture.openAsync(mainProcess);
      await videos.enlargeAsync();
      await videos.playLargeAsync(PLAYER);
      const pointer = await SystemPointerFixture.watchAsync(mainProcess, systemMouse);
      await pointer.expectPageFollowsAsync(false);

      for (const round of [1, 2, 3])
        await test.step(`time ${round}`, async () => {
          await videos.openByPressAsync();
          await pointer.expectPageFollowsAsync(true);

          if (isByEscape)
            await videos.pressEscapeAsync();
          await videos.leaveFullScreenAsync();
          await pointer.expectPageFollowsAsync(false);
          await pointer.expectWindowFollowsAsync("[data-fixture-content=notes-list]");
        });
    });
});
