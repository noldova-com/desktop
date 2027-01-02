/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { SoundingSitesFixture } from "./fixtures/sounding-sites.fixture.ts";
import { SoundStatesFixture } from "./fixtures/sound-states.fixture.ts";
import { WebViewSoundFixture } from "./fixtures/web-view-sound.fixture.ts";

test("a muted view stays muted through a press, a reload and another site, tells what its page plays, and is heard again once unmuted", async ({ mainProcess }) => {
  await using sites = await SoundingSitesFixture.openAsync(mainProcess);
  const tab = await sites.openPageAsync(`${sites.known}/first`);
  const view = await tab.readViewAsync();
  const states = await SoundStatesFixture.openAsync(mainProcess, view);
  await tab.pressAsync();
  await tab.runAsync("start()");
  await expect.poll(() => tab.isHeardAsync()).toBe(true);
  await expect.poll(() => states.readAsync()).toEqual(["plays heard"]);

  expect(await states.muteAsync(true)).toBe(true);
  await expect.poll(() => tab.isMutedAsync()).toBe(true);
  await tab.pressAsync();
  expect(await tab.isMutedAsync()).toBe(true);
  await tab.reloadAsync();
  expect(await tab.runAsync("presses")).toBe(0);
  expect(await tab.isMutedAsync()).toBe(true);
  await tab.followAsync(`${sites.other}/second`);
  await tab.waitAsync(`${sites.other}/second`);
  await expect.poll(async () => (await states.readAsync()).at(-1)).toBe("rests muted");
  await tab.pressAsync();
  await tab.runAsync("start()");
  await expect.poll(async () => (await states.readAsync()).at(-1)).toBe("plays muted");
  expect(await tab.isMutedAsync()).toBe(true);

  expect(await states.muteAsync(false)).toBe(true);
  await expect.poll(() => tab.isHeardAsync()).toBe(true);
  expect((await states.readAsync()).at(-1)).toBe("plays heard");
  expect(await PageBridgeFixture.evaluateAsync(mainProcess.window, (bridge, id) => bridge.muteWebView("notes", id, true), view)).toBe(false);
  await mainProcess.checkpointAsync("web-view-mute");
});

test("a view's mute silences a pop-up of its page, and ends for both", async ({ mainProcess }) => {
  await using sounds = await WebViewSoundFixture.openAsync(mainProcess);
  const view = await mainProcess.window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty;
  const states = await SoundStatesFixture.openAsync(mainProcess, view);
  await sounds.openPopUpOnPressAsync(true);
  await expect.poll(() => sounds.playInPopUpAsync()).toBe("heard");

  expect(await states.muteAsync(true)).toBe(true);
  expect([await sounds.playInPopUpAsync(), await sounds.isSilentAsync()]).toEqual(["silent", true]);
  expect(await states.muteAsync(false)).toBe(true);
  expect([await sounds.playInPopUpAsync(), await sounds.isSilentAsync()]).toEqual(["heard", false]);

  expect(await sounds.closePopUpAsync()).toBe(1);
  await mainProcess.checkpointAsync("web-view-mute-pop-up");
});

test("a muted view's pop-up is silent from its start, also while its opener fills it without an address", async ({ mainProcess }) => {
  await using sounds = await WebViewSoundFixture.openAsync(mainProcess);
  const view = await mainProcess.window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view") ?? String.empty;
  const states = await SoundStatesFixture.openAsync(mainProcess, view);
  expect(await states.muteAsync(true)).toBe(true);

  await sounds.openEmptyPopUpOnPressAsync();
  await expect.poll(() => sounds.readEmptyPopUpAsync()).toBe("about:blank silent");
  expect(await states.muteAsync(false)).toBe(true);
  await expect.poll(async () => {
    await sounds.pressInPopUpAsync();
    return await sounds.readEmptyPopUpAsync();
  }).toBe("about:blank heard");
  expect(await states.muteAsync(true)).toBe(true);
  expect(await sounds.readEmptyPopUpAsync()).toBe("about:blank silent");
  await sounds.pressInPopUpAsync();
  expect(await sounds.readEmptyPopUpAsync()).toBe("about:blank silent");

  expect(await sounds.closePopUpAsync()).toBe(1);
  await mainProcess.checkpointAsync("web-view-mute-empty-pop-up");
});
