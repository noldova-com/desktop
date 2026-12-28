/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { test } from "./fixtures/main-process-test.fixture.ts";
import { SystemMouse } from "./fixtures/system-mouse.ts";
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
  test.beforeEach(({ mainProcess }) => new SystemMouse(mainProcess).moveAsync({ x: -20, y: -20 }));

  for (const isByEscape of [true, false])
    test(`reaches a page in full screen, and the page and the window after ${isByEscape ? "Escape" : "the page"} ended it, each of three times`, async ({ mainProcess }) => {
      await using videos = await WebViewVideoFixture.openAsync(mainProcess);
      await videos.enlargeAsync();
      await videos.playLargeAsync(PLAYER);
      const pointer = await SystemPointerFixture.watchAsync(mainProcess);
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
