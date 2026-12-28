/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { SystemMouse } from "./fixtures/system-mouse.ts";
import { WebViewVideoFixture } from "./fixtures/web-view-video.fixture.ts";

const icon = "142 20 32 icon";
const words = "142 20 32 words";

test("a playing video gets the button at its top middle as the person points at it, its words come with the icon in place, and a press moves the video without the page seeing it", async ({ mainProcess }) => {
  await using videos = await WebViewVideoFixture.openAsync(mainProcess);
  await videos.enlargeAsync();
  await videos.playLargeAsync();
  await videos.expectButtonAsync(null);

  await videos.expectButtonAtAsync(60, 150, icon);
  await expect(async () => {
    await videos.expectButtonAtAsync(158, 36, words);
    await videos.expectButtonAfterAsync("dispatchEvent(new Event(\"resize\"))", words);
  }).toPass({ timeout: 20_000 });
  await videos.expectButtonAtAsync(60, 150, icon);
  await videos.pressButtonAsync(158, 36, words);

  await videos.expectHeardAsync([true, false]);
  await videos.expectButtonAsync(null);
  expect(await videos.countPressesAsync()).toBe(0);
  await videos.expectNoButtonAtAsync(60, 150);
  await videos.leaveFromOutsideAsync();
  await videos.expectHeardAsync([false, true]);
  await mainProcess.checkpointAsync("web-view-video-button");
});

test("the button goes once the pointer rests, leaves the video or the video stops, and comes back with the next move", async ({ mainProcess }) => {
  await using videos = await WebViewVideoFixture.openAsync(mainProcess);
  await videos.enlargeAsync();
  await videos.playLargeAsync();

  await videos.expectButtonAtAsync(60, 150, icon);
  await videos.expectButtonAsync(null);
  await videos.expectButtonAtAsync(62, 150, icon);
  await videos.pointAsync(60, 230);
  await videos.expectButtonAsync(null);
  await expect(async () => {
    await videos.runAsync("video.style.top = \"8px\"");
    await videos.expectButtonAtAsync(60, 150, icon);
    await videos.expectButtonAfterAsync("video.style.top = \"20px\"; dispatchEvent(new Event(\"resize\"))", "142 32 32 icon");
  }).toPass({ timeout: 20_000 });
  await videos.expectButtonAfterAsync("await new Promise(resolve => { video.addEventListener(\"pause\", resolve); video.pause(); })", null);
});

test("a video under a player's own layer, in an open shadow root or deaf to the pointer gets the button, and in a frame of another site too", async ({ mainProcess }) => {
  await using videos = await WebViewVideoFixture.openAsync(mainProcess);
  await videos.enlargeAsync();
  const layer = "const layer = document.createElement(\"div\"); layer.style = \"position:absolute;inset:0;height:220px\"; document.body.append(layer);";

  for (const [around, change] of [
    ["document.body", layer],
    ["document.body.appendChild(document.createElement(\"div\")).attachShadow({ mode: \"open\" })", ""],
    ["document.body", "video.style.pointerEvents = \"none\";"]
  ] as const) {
    await videos.playLargeAsync(around);
    await videos.runAsync(change);
    await videos.expectButtonAtAsync(60, 150, icon);
    await videos.pressButtonAsync(158, 36, words);
    await videos.expectHeardAsync([true, false]);
    await videos.leaveByPageAsync();
    await videos.expectHeardAsync([false, false]);
  }
  await videos.showAsync("/plain");
  const frame = await videos.addFrameAsync();
  await videos.growFrameAsync();
  await videos.playLargeAsync("document.body", frame);
  await videos.expectButtonAtAsync(60, 150, icon, frame);
  await videos.pressButtonAsync(158, 36, words, frame);
  await videos.expectHeardAsync([true, false]);
  expect(await videos.countPressesAsync(frame)).toBe(0);
});

test.describe("over the whole window", () => {
  test.use({ mainProcessWindowPlacement: true });
  test.beforeEach(({ mainProcess }) => new SystemMouse(mainProcess).moveAsync({ x: -20, y: -20 }));

  test("a video in a player's full screen or in a modal dialog gets the button where a press reaches it, which goes by itself there too, and one in full screen by itself gets none", async ({ mainProcess }) => {
    await using videos = await WebViewVideoFixture.openAsync(mainProcess);
    await videos.enlargeAsync();
    const fill = "position:fixed;inset:0;margin:0;border:0;padding:0;width:100vw;height:100vh;max-width:none;max-height:none";
    const leave = "document.body.dispatchEvent(new PointerEvent(\"pointerout\", { bubbles: true }))";
    const player = "const player = document.createElement(\"div\"); document.body.append(player); globalThis.enter = () => player.requestFullscreen();";
    const dialog = `const dialog = document.createElement("dialog"); dialog.style = "${fill}"; globalThis.enter = () => dialog.showModal();`;

    for (const make of [
      `${player} return player;`,
      `${player} return player.attachShadow({ mode: "open" });`,
      `${dialog} document.body.append(dialog); return dialog;`,
      `${dialog} dialog.append(document.createElement("slot"));
        const host = document.createElement("div"); host.attachShadow({ mode: "open" }).append(dialog); document.body.append(host); return host;`
    ]) {
      await videos.playLargeAsync(`(() => { ${make} })()`);
      await videos.openByPressAsync();
      await videos.expectButtonAtAsync(60, 150, icon);
      await videos.pressButtonAsync(158, 36, words);
      await videos.expectHeardAsync([true, false]);
      expect(await videos.countPressesAsync()).toBe(0);
      await videos.leaveByPageAsync();
      await videos.expectHeardAsync([false, false]);
      await videos.leaveFullScreenAsync();
    }
    await videos.playLargeAsync(`(() => { ${player} return player; })()`);
    await expect(async () => {
      await videos.leaveFullScreenAsync();
      await videos.pressAsync();
      await videos.expectButtonAtAsync(60, 150, icon);
      await videos.openWithoutMoveAsync();
      await videos.expectButtonAfterAsync(leave, icon);
    }).toPass({ timeout: 30_000 });
    await videos.expectButtonAsync(null);
    await videos.expectButtonAtAsync(60, 150, icon);
    await videos.expectButtonAfterAsync(leave, null);
    await videos.leaveFullScreenAsync();
    await videos.playLargeAsync();
    await videos.runAsync("globalThis.enter = () => video.requestFullscreen()");
    await videos.openByPressAsync();
    await videos.expectNoButtonAtAsync(60, 150);
    await videos.leaveFullScreenAsync();
    await videos.expectButtonAtAsync(64, 150, icon);
  });
});

test("no button comes on a small, still, unseen or forbidden video, under something else in front of it, or while an agent uses the page", async ({ mainProcess }) => {
  await using videos = await WebViewVideoFixture.openAsync(mainProcess);
  await videos.enlargeAsync();

  for (const [change, back] of [
    ["video.style.width = \"299px\"", "video.style.width = \"308px\""],
    ["video.style.height = \"169px\"", "video.style.height = \"200px\""],
    ["video.pause()", "video.play()"],
    ["video.disablePictureInPicture = true", "video.disablePictureInPicture = false"],
    ["video.style.opacity = \"0\"", "video.style.opacity = \"1\""],
    ["video.style.visibility = \"hidden\"; video.style.pointerEvents = \"none\"", "video.style.visibility = \"visible\""],
    ["const front = document.createElement(\"div\"); front.id = \"front\"; front.style = \"position:fixed;inset:0\"; document.body.append(front)", "document.getElementById(\"front\").remove()"]
  ] as const) {
    await videos.playLargeAsync();
    await videos.runAsync(change);
    await videos.expectNoButtonAtAsync(60, 150);
    await videos.runAsync(back);
    await videos.expectButtonAtAsync(64, 150, icon);
    await videos.pointAsync(60, 230);
    await videos.expectButtonAsync(null);
  }
  await videos.expectButtonAtAsync(60, 150, icon);
  await videos.controlAsync(true);
  await videos.expectButtonAsync(null);
  await videos.expectNoButtonAtAsync(64, 150);
});

test("the menu of a video moves it into the small window, long after the press too, and offers that only where it can", async ({ mainProcess }) => {
  await using videos = await WebViewVideoFixture.openAsync(mainProcess);
  await videos.enlargeAsync();

  for (const around of ["document.body", "document.body.appendChild(document.createElement(\"div\")).attachShadow({ mode: \"open\" })"]) {
    await videos.playLargeAsync(around);
    expect(await videos.readMenuAsync(60, 150)).toContain("OpenPictureInPicture");
    await expect.poll(() => videos.isPressFreshAsync(), { timeout: 15_000 }).toBe(false);
    expect(await videos.actAsync("OpenPictureInPicture")).toBe(true);
    await videos.expectHeardAsync([true, false]);
    expect(await videos.readMenuAsync(60, 150)).not.toContain("OpenPictureInPicture");
    await videos.leaveByPageAsync();
    await videos.expectHeardAsync([false, false]);
  }
  await videos.runAsync("video.disablePictureInPicture = true");
  expect(await videos.readMenuAsync(60, 150)).not.toContain("OpenPictureInPicture");
});
