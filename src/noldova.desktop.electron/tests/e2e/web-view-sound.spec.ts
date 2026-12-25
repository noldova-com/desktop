/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { WebViewSoundFixture } from "./fixtures/web-view-sound.fixture.ts";

test("a page plays no sound before the person presses on its site, while its muted video starts by itself, and the site's next page isn't silenced again", async ({ mainProcess }) => {
  await using sounds = await WebViewSoundFixture.openAsync(mainProcess);

  expect([await sounds.playSoundAsync(), await sounds.playMutedVideoAsync(), await sounds.isSilentAsync()]).toEqual(["NotAllowedError", "plays", true]);
  await sounds.pressAsync();
  expect(await sounds.playSoundAsync()).toBe("plays");
  await expect.poll(() => sounds.isSilentAsync()).toBe(false);
  await sounds.loadAsync();
  expect(await sounds.isSilentAsync()).toBe(false);
  await mainProcess.checkpointAsync("web-view-sound");
});

test("a page an agent clicked in stays silent, though the engine lets it play then, until the person presses on it", async ({ mainProcess }) => {
  await using sounds = await WebViewSoundFixture.openAsync(mainProcess);
  await sounds.controlAsync(true);

  expect(await sounds.clickAsAgentAsync()).toBe(true);
  expect([await sounds.playSoundAsync(), await sounds.isSilentAsync()]).toEqual(["plays", true]);
  await sounds.controlAsync(false);
  await expect(async () => {
    await sounds.pressAsync();
    expect(await sounds.isSilentAsync()).toBe(false);
  }).toPass({ timeout: 20_000 });
});

test("a pop-up of the site the person pressed on is heard, as its page is", async ({ mainProcess }) => {
  await using sounds = await WebViewSoundFixture.openAsync(mainProcess);

  await sounds.openPopUpOnPressAsync(true);

  await expect.poll(() => sounds.playInPopUpAsync()).toBe("heard");
  expect(await sounds.closePopUpAsync()).toBe(1);
});

test("a pop-up of a site the person never pressed on is silent", async ({ mainProcess }) => {
  await using sounds = await WebViewSoundFixture.openAsync(mainProcess);

  await sounds.openPopUpOnPressAsync(false);

  await expect.poll(() => sounds.playInPopUpAsync()).toBe("silent");
  expect(await sounds.closePopUpAsync()).toBe(1);
});
