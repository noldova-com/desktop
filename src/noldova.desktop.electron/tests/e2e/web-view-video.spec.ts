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
