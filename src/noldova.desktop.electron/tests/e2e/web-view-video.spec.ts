/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { WebViewVideoFixture } from "./fixtures/web-view-video.fixture.ts";

test("a module hears a page's video move into the small window and leave it, also a video no event of the page shows, and is asked for the page only when the page didn't end it itself", async ({ mainProcess }) => {
  await using videos = await WebViewVideoFixture.openAsync(mainProcess);

  for (const place of ["document.body.append(video)", "document.body.appendChild(document.createElement(\"div\")).attachShadow({ mode: \"closed\" }).append(video)", ""]) {
    await videos.playAsync(place);
    expect(await videos.moveOutAsync()).toBe("moved");
    await videos.expectHeardAsync([true, false]);
    await videos.leaveByPageAsync();
    await videos.expectHeardAsync([false, false]);
    expect(await videos.moveOutAsync()).toBe("moved");
    await videos.leaveFromOutsideAsync();
    await videos.expectHeardAsync([true, false], [false, true]);
  }
  await mainProcess.checkpointAsync("web-view-video");
});

test("no video of a page an agent controls moves into the small window, in the page or in a frame of another site, while one the person moved there before stays", async ({ mainProcess }) => {
  await using videos = await WebViewVideoFixture.openAsync(mainProcess);
  const frame = await videos.addFrameAsync();
  await videos.playAsync("document.body.append(video)");
  await videos.playAsync("document.body.append(video)", frame);
  expect(await videos.moveOutAsync()).toBe("moved");
  await videos.expectHeardAsync([true, false]);

  await videos.controlAsync(true);
  expect([await videos.moveOutAsync(), await videos.moveOutAsync(frame)]).toEqual(["NotAllowedError", "NotAllowedError"]);
  await videos.expectHeardAsync();
  await videos.leaveByPageAsync();
  await videos.expectHeardAsync([false, false]);
  await videos.controlAsync(false);

  expect(await videos.moveOutAsync(frame)).toBe("moved");
  await videos.expectHeardAsync([true, false]);
});

test("a module hears at once that a video left with its page or its frame's page, and hears the next page's video", async ({ mainProcess }) => {
  await using videos = await WebViewVideoFixture.openAsync(mainProcess);

  for (const isOtherSite of [false, true]) {
    await videos.playAsync("document.body.append(video)");
    expect(await videos.moveOutAsync()).toBe("moved");
    await videos.expectHeardAsync([true, false]);
    await videos.showAsync(isOtherSite ? "/plain" : "/empty", isOtherSite);
    await videos.expectHeardAsync([false, false]);
  }
  await videos.showAsync("/plain");
  const frame = await videos.addFrameAsync();
  await videos.playAsync("document.body.append(video)", frame);
  expect(await videos.moveOutAsync(frame)).toBe("moved");
  await videos.expectHeardAsync([true, false]);
  await videos.leaveFrameAsync(frame, "/button");
  await videos.expectHeardAsync([false, false]);
  await videos.playAsync("document.body.append(video)");
  expect(await videos.moveOutAsync()).toBe("moved");
  await videos.expectHeardAsync([true, false]);
});

test("a video of another tab that takes the small window never asks for the first tab, and neither does a page that forbids the small window for a moment", async ({ mainProcess }) => {
  await using videos = await WebViewVideoFixture.openAsync(mainProcess);
  await videos.showInOtherViewAsync("/plain");
  await videos.playAsync("document.body.append(video)");
  await videos.playAsync("document.body.append(video)", null, 1);
  expect(await videos.moveOutAsync()).toBe("moved");
  await videos.expectHeardAsync([true, false]);

  expect(await videos.moveOutAsync(null, 1)).toBe("moved");
  await videos.expectHeardInAnyOrderAsync([false, false], [true, false]);
  expect(await videos.moveOutAsync()).toBe("moved");
  await videos.expectHeardInAnyOrderAsync([false, false], [true, false]);
  await videos.forbidForAMomentAsync();
  await videos.expectHeardAsync([false, false]);
});

test("a video the video's own buttons move out of an open or a closed shadow root is heard, and leaves at once while an agent controls the page", async ({ mainProcess }) => {
  await using videos = await WebViewVideoFixture.openAsync(mainProcess);

  for (const mode of ["open", "closed"]) {
    await videos.showAsync("/plain");
    await videos.playAsync(`document.body.appendChild(document.createElement("div")).attachShadow({ mode: "${mode}" }).append(video)`);
    await videos.pressAsync();
    expect(await videos.moveOutUnseenAsync()).toBe("moved");
    await videos.pressAsync();
    await videos.expectHeardAsync([true, false]);
    await videos.leaveFromOutsideAsync();
    await videos.expectHeardAsync([false, true]);

    await videos.controlAsync(true);
    await videos.pressAsync();
    expect(await videos.moveOutUnseenAsync()).toBe("moved");
    await videos.pressAsync();
    await videos.expectNoneOutAsync();
    await videos.expectHeardAsync();
    await videos.controlAsync(false);
  }
});

test("a module hears only the real moves of a page's video, and hears it leave also after the page wrote itself anew", async ({ mainProcess }) => {
  await using videos = await WebViewVideoFixture.openAsync(mainProcess);
  await videos.playAsync("document.body.append(video)");
  await videos.makeUpMovesAsync("document.body", "enterpictureinpicture", "leavepictureinpicture");
  expect(await videos.moveOutAsync()).toBe("moved");
  await videos.makeUpMovesAsync("video", "leavepictureinpicture");
  await videos.leaveByPageAsync();
  await videos.expectHeardAsync([true, false], [false, false]);

  expect(await videos.moveOutAsync()).toBe("moved");
  await videos.expectHeardAsync([true, false]);
  await videos.writeAnewAsync();
  await videos.expectHeardAsync();
  await videos.leaveFromOutsideAsync();
  await videos.expectHeardAsync([false, false]);

  await videos.showAsync("/plain");
  await videos.playAsync("");
  expect(await videos.moveOutAsync()).toBe("moved");
  await videos.expectHeardAsync([true, false]);
  await videos.writeAnewAsync("document.exitPictureInPicture();");
  await videos.expectHeardAsync([false, false]);
});
