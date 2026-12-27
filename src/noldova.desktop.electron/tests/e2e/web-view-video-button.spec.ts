/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { WebViewVideoFixture } from "./fixtures/web-view-video.fixture.ts";

const icon = "142 20 32 icon";
const words = "142 20 32 words";

test("a playing video gets the button at its top middle as the person points at it, its words come with the icon in place, and a press moves the video without the page seeing it", async ({ mainProcess }) => {
  await using videos = await WebViewVideoFixture.openAsync(mainProcess);
  await videos.enlargeAsync();
  await videos.playLargeAsync();
  await videos.expectButtonAsync(null);

  await videos.pointAsync(60, 150);
  await videos.expectButtonAsync(icon);
  await videos.pointAsync(158, 36);
  await videos.expectButtonAsync(words);
  await videos.pointAsync(60, 150);
  await videos.expectButtonAsync(icon);
  await videos.pointAsync(158, 36);
  await videos.clickAsync();

  await videos.expectHeardAsync([true, false]);
  await videos.expectButtonAsync(null);
  expect(await videos.countPressesAsync()).toBe(0);
  await videos.expectNoButtonAtAsync(60, 150);
  await videos.leaveFromOutsideAsync();
  await videos.expectHeardAsync([false, true]);
});

test("the button goes once the pointer rests, leaves the video or the video stops, and comes back with the next move", async ({ mainProcess }) => {
  await using videos = await WebViewVideoFixture.openAsync(mainProcess);
  await videos.enlargeAsync();
  await videos.playLargeAsync();

  await videos.pointAsync(60, 150);
  await videos.expectButtonAsync(icon);
  await videos.expectButtonAsync(null);
  await videos.pointAsync(62, 150);
  await videos.expectButtonAsync(icon);
  await videos.pointAsync(60, 230);
  await videos.expectButtonAsync(null);
  await videos.pointAsync(60, 150);
  await videos.expectButtonAsync(icon);
  await videos.runAsync("video.style.top = \"20px\"; dispatchEvent(new Event(\"resize\"));");
  await videos.expectButtonAsync("142 32 32 icon");
  await videos.runAsync("video.pause()");
  await videos.expectButtonAsync(null);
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
    await videos.pointAsync(60, 150);
    await videos.expectButtonAsync(icon);
    await videos.pointAsync(158, 36);
    await videos.clickAsync();
    await videos.expectHeardAsync([true, false]);
    await videos.leaveByPageAsync();
    await videos.expectHeardAsync([false, false]);
  }
  await videos.showAsync("/plain");
  const frame = await videos.addFrameAsync();
  await videos.growFrameAsync();
  await videos.playLargeAsync("document.body", frame);
  await videos.pointAsync(60, 150);
  await videos.expectButtonAsync(icon, frame);
  await videos.pointAsync(158, 36);
  await videos.clickAsync();
  await videos.expectHeardAsync([true, false]);
  expect(await videos.countPressesAsync(frame)).toBe(0);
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
    await videos.pointAsync(64, 150);
    await videos.expectButtonAsync(icon);
    await videos.pointAsync(60, 230);
    await videos.expectButtonAsync(null);
  }
  await videos.pointAsync(60, 150);
  await videos.expectButtonAsync(icon);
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
