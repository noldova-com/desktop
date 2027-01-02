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
import { SoundingTabFixture } from "./fixtures/sounding-tab.fixture.ts";

const { STARTED, SILENT, WAITING } = SoundingTabFixture;

test("a site whose sound the person heard for seven seconds after a press starts it by itself in a fresh tab, and no other site does", async ({ mainProcess }) => {
  await using sites = await SoundingSitesFixture.openAsync(mainProcess);
  const first = await sites.openPageAsync(`${sites.known}/first`);
  await expect.poll(() => first.readAsync()).toEqual(WAITING);

  await first.pressAsync();
  await first.runAsync("start()");

  await expect.poll(() => first.readAsync()).toEqual({ outcome: "plays", isPressed: true, isHeard: true });
  await expect(async () => {
    const next = await sites.openPageAsync(`${sites.known}/next`);
    await expect.poll(() => next.readAsync(), { timeout: 2_000 }).toEqual(STARTED);
  }).toPass({ timeout: 60_000 });
  const other = await sites.openPageAsync(`${sites.other}/first`);
  await expect.poll(() => other.readAsync()).toEqual(WAITING);
  await mainProcess.checkpointAsync("web-view-autoplay");
});

test("a tab that went from an allowed site to another one plays there without sound until the press, and is heard again back at the allowed one, also by Back and Forward", async ({ mainProcess }) => {
  await using sites = await SoundingSitesFixture.openAsync(mainProcess);
  const setup = await sites.openTabAsync("about:blank");
  await sites.setAsync(setup, sites.known, "Allow");
  const tab = await sites.openPageAsync(`${sites.known}/first`);
  await expect.poll(() => tab.readAsync()).toEqual(STARTED);

  await tab.followAsync(`${sites.other}/second`);
  await tab.waitAsync(`${sites.other}/second`);
  await expect.poll(() => tab.readAsync()).toEqual(SILENT);
  await tab.leaveAsync(-1);
  await tab.waitAsync(`${sites.known}/first`);
  await expect.poll(() => tab.isMutedAsync()).toBe(false);
  await tab.leaveAsync(1);
  await tab.waitAsync(`${sites.other}/second`);
  await expect.poll(() => tab.isMutedAsync()).toBe(true);
  await tab.pressAsync();

  await expect.poll(() => tab.isMutedAsync()).toBe(false);
});

for (const { way, path, leaveAsync } of [
  { way: "a redirect", path: "/held-redirected", leaveAsync: (tab: SoundingTabFixture, sites: SoundingSitesFixture) => tab.followAsync(`${sites.known}/leaving`) },
  { way: "a frame that navigates the tab", path: "/held-framed", leaveAsync: (tab: SoundingTabFixture, sites: SoundingSitesFixture) => tab.followInFrameAsync(`${sites.other}/held-framed`) }
])
  test(`an allowed page is silent before another site's page answers ${way}, and that page stays silent until the press`, async ({ mainProcess }) => {
    await using sites = await SoundingSitesFixture.openAsync(mainProcess);
    const setup = await sites.openTabAsync("about:blank");
    await sites.setAsync(setup, sites.known, "Allow");
    const tab = await sites.openPageAsync(`${sites.known}/first`);
    await expect.poll(() => tab.readAsync()).toEqual(STARTED);

    await leaveAsync(tab, sites);
    await sites.waitForHeldAsync(path);
    const waiting = await tab.isMutedAsync();
    sites.release(path);
    await tab.waitAsync(`${sites.other}${path}`);

    expect(waiting).toBe(true);
    await expect.poll(() => tab.readAsync()).toEqual(SILENT);
    await tab.pressAsync();
    await expect.poll(() => tab.isHeardAsync()).toBe(true);
  });

test("a page that waits for the next one stays silent from the start of a load to another site, through a press and an address typed meanwhile, until a page shows", async ({ mainProcess }) => {
  await using sites = await SoundingSitesFixture.openAsync(mainProcess);
  const setup = await sites.openTabAsync("about:blank");
  await sites.setAsync(setup, sites.known, "Allow");
  const tab = await sites.openPageAsync(`${sites.known}/first`);
  await expect.poll(() => tab.readAsync()).toEqual(STARTED);

  await tab.followAsync(`${sites.other}/held-other`);
  await sites.waitForHeldAsync("/held-other");
  const waiting = await tab.isMutedAsync();
  await tab.pressAsync();
  const pressed = await tab.isMutedAsync();
  await tab.typeAsync(`${sites.known}/held-known`);
  await sites.waitForHeldAsync("/held-known");
  sites.release("/held-other");
  const replaced = await tab.isMutedAsync();
  sites.release("/held-known");
  await tab.waitAsync(`${sites.known}/held-known`);

  expect([waiting, pressed, replaced]).toEqual([true, true, true]);
  await expect.poll(() => tab.isHeardAsync()).toBe(true);
});

test("a silent page stays silent while an allowed site's page loads, which then is heard by itself", async ({ mainProcess }) => {
  await using sites = await SoundingSitesFixture.openAsync(mainProcess);
  const setup = await sites.openTabAsync("about:blank");
  await sites.setAsync(setup, sites.known, "Allow");
  const tab = await sites.openPageAsync(`${sites.known}/first`);
  await tab.followAsync(`${sites.other}/second`);
  await tab.waitAsync(`${sites.other}/second`);
  await expect.poll(() => tab.readAsync()).toEqual(SILENT);

  await tab.followAsync(`${sites.known}/held`);
  await sites.waitForHeldAsync("/held");
  const waiting = await tab.isMutedAsync();
  sites.release("/held");
  await tab.waitAsync(`${sites.known}/held`);

  expect(waiting).toBe(true);
  await expect.poll(() => tab.readAsync()).toEqual(STARTED);
});

test("an allowed page is heard again once a load to another site ends without a page, and a setting changed while a load waits counts for the page that shows", async ({ mainProcess }) => {
  await using sites = await SoundingSitesFixture.openAsync(mainProcess);
  const setup = await sites.openTabAsync("about:blank");
  await sites.setAsync(setup, sites.known, "Allow");
  const tab = await sites.openPageAsync(`${sites.known}/first`);
  await expect.poll(() => tab.readAsync()).toEqual(STARTED);

  for (const [path, endAsync] of [
    ["/held-empty", () => Promise.resolve(sites.release("/held-empty", 204))],
    ["/held-file", () => Promise.resolve(sites.releaseAsDownload("/held-file"))],
    ["/held-stopped", () => tab.runAsync("stop()")]
  ] as const) {
    await tab.followAsync(`${sites.other}${path}`);
    await sites.waitForHeldAsync(path);
    expect(await tab.isMutedAsync(), path).toBe(true);
    await endAsync();
    await expect.poll(() => tab.readAsync(), path).toEqual(STARTED);
  }
  await tab.followAsync(`${sites.known}/held-known`);
  await sites.waitForHeldAsync("/held-known");
  const allowed = await tab.isMutedAsync();
  await sites.setAsync(tab, sites.known, "Block");
  const blocked = await tab.isMutedAsync();
  sites.release("/held-known");
  await tab.waitAsync(`${sites.known}/held-known`);

  expect([allowed, blocked]).toEqual([false, true]);
  await expect.poll(() => tab.readAsync()).toEqual(SILENT);
});

test("a tab opened for an allowed site comes back from sleep with its sound", async ({ mainProcess }) => {
  await using sites = await SoundingSitesFixture.openAsync(mainProcess);
  const setup = await sites.openTabAsync("about:blank");
  await sites.setAsync(setup, sites.known, "Allow");
  const tab = await sites.openPageAsync(`${sites.known}/first`);
  await expect.poll(() => tab.readAsync()).toEqual(STARTED);
  await tab.runAsync("sound.pause()");
  const view = await tab.readViewAsync();

  await expect.poll(() => PageBridgeFixture.evaluateAsync(mainProcess.window, (t, id) => {
    t.setWebViewShown("pages", id, false);
    return t.sleepWebView("pages", id, false);
  }, view)).toBe("Asleep");
  await sites.reloadAsync(tab, `${sites.known}/first`);
  await tab.waitAsync(`${sites.known}/first`);

  await expect.poll(() => tab.readAsync()).toEqual(STARTED);
});

test("a tab that started elsewhere waits for a press at an allowed site, and a page it opens in a fresh tab doesn't", async ({ mainProcess }) => {
  await using sites = await SoundingSitesFixture.openAsync(mainProcess);
  const setup = await sites.openTabAsync("about:blank");
  await sites.setAsync(setup, sites.known, "Allow");
  const strict = await sites.openPageAsync(`${sites.other}/first`);
  await strict.showAsync(`${sites.known}/first`);
  await expect.poll(() => strict.readAsync()).toEqual(WAITING);
  const searched = await sites.openPageAsync(`${sites.other}/search`);
  await searched.pressAsync();
  await searched.followAsync(`${sites.known}/found`);
  await searched.waitAsync(`${sites.known}/found`);
  await expect.poll(() => searched.readAsync()).toEqual(WAITING);
  await searched.pressAsync();
  await searched.runAsync("start()");
  await expect.poll(() => searched.isHeardAsync()).toBe(true);

  const fresh = await sites.openPageAsync(`${sites.known}/first`);

  await expect.poll(() => fresh.readAsync()).toEqual(STARTED);
});

for (const isTypedAtOnce of [true, false])
  test(`an empty tab starts the sound of an allowed site typed ${isTypedAtOnce ? "at once" : "later"}, asks for it once, and keeps the address and the keyboard in the field`, async ({ mainProcess }) => {
    await using sites = await SoundingSitesFixture.openAsync(mainProcess);
    const setup = await sites.openTabAsync("about:blank");
    await sites.setAsync(setup, sites.known, "Allow");
    const tab = await sites.openTabAsync("about:blank");
    if (!isTypedAtOnce)
      await expect.poll(() => tab.readConnectedAsync()).toBe("about:blank");

    await tab.typeAsync(`${sites.known}/typed`);
    await mainProcess.window.keyboard.press("End");
    await mainProcess.window.keyboard.type("?more");
    await tab.waitAsync(`${sites.known}/typed`);

    await expect.poll(() => tab.readAsync()).toEqual(STARTED);
    await expect(tab.address).toBeFocused();
    await expect(tab.address).toHaveValue(`${sites.known}/typed?more`);
    expect(sites.countOf("/typed")).toBe(1);
    await tab.address.fill(`${sites.known}/typed`);
  });

test("an empty tab whose module hides its view until there is a page starts the sound of an allowed site typed there, and asks for it once", async ({ mainProcess }) => {
  await using sites = await SoundingSitesFixture.openAsync(mainProcess);
  const setup = await sites.openTabAsync("about:blank");
  await sites.setAsync(setup, sites.known, "Allow");
  const tab = await sites.openTabAsync("about:blank");
  await expect.poll(() => tab.readConnectedAsync()).toBe("about:blank");
  await tab.hideViewAsync();

  await tab.typeAsync(`${sites.known}/typed`);
  await tab.waitAsync(`${sites.known}/typed`);
  await expect(tab.address).toBeFocused();
  await tab.showViewAsync();

  await expect.poll(() => tab.readAsync()).toEqual(STARTED);
  expect(sites.countOf("/typed")).toBe(1);
});

test("an empty tab that had the keyboard after another tab's page keeps it at an allowed site", async ({ mainProcess }) => {
  await using sites = await SoundingSitesFixture.openAsync(mainProcess);
  const setup = await sites.openTabAsync("about:blank");
  await sites.setAsync(setup, sites.known, "Allow");
  const before = await sites.openPageAsync(`${sites.other}/first`);
  await before.pressAsync();
  const tab = await sites.openTabAsync("about:blank");
  await expect.poll(() => tab.readConnectedAsync()).toBe("about:blank");
  await tab.focusPageAsync();

  await tab.goAsync(`${sites.known}/asked`);
  await tab.waitAsync(`${sites.known}/asked`);

  await expect.poll(() => tab.readAsync()).toEqual(STARTED);
  await expect.poll(() => tab.hasKeyboardAsync()).toBe(true);
  expect(sites.countOf("/asked")).toBe(1);
});

test("a tab whose page isn't attached yet reads as not connected", async ({ mainProcess }) => {
  await using sites = await SoundingSitesFixture.openAsync(mainProcess);
  const tab = await sites.openTabAsync("about:blank");
  await expect.poll(() => tab.readConnectedAsync()).toBe("about:blank");

  await tab.putUnattachedPageFirstAsync();
  expect(await tab.readConnectedAsync()).toBeNull();

  await tab.removeFirstPageAsync();
  expect(await tab.readConnectedAsync()).toBe("about:blank");
});

test("the test's sites close their server when their setup fails", async ({ mainProcess }) => {
  let address = String.empty;

  const opening = SoundingSitesFixture.openAsync(mainProcess, sites => {
    address = sites.known;
    return Promise.reject(new Error("The setup failed."));
  });

  await expect(opening).rejects.toThrow("The setup failed.");
  await expect(fetch(address.replace("known.localhost", "127.0.0.1"))).rejects.toThrow("fetch failed");
});
