/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { WebViewBrowserNameFixture } from "./fixtures/web-view-browser-name.fixture.ts";

const systems = new Map([["win32", "Windows NT 10.0; Win64; x64"], ["darwin", "Macintosh; Intel Mac OS X 10_15_7"], ["linux", "X11; Linux x86_64"]]);

test("the pages, frames, workers, sockets, downloads and pop-ups of a module that names a browser all present it, the client hints fit it, and the app's own window keeps its user agent", async ({ mainProcess }) => {
  await using names = await WebViewBrowserNameFixture.openAsync(mainProcess);
  const engine = await mainProcess.application.evaluate(() => process.versions.chrome);
  const [major] = engine.split(".");
  const named = `Mozilla/5.0 (${systems.get(process.platform) ?? "unknown"}) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/${major ?? "none"}.0.0.0 Safari/537.36 SampleBrowser/1.2.3`;
  const places = ["page", "frame", "other-frame", "worker", "shared-worker"];
  await expect.poll(() => places.filter(t => names.readTold(t) === null)).toEqual([]);

  await names.visitPopUpAsync();
  await names.runAsync("void document.getElementById(\"file\").click()");
  await expect.poll(() => ["/socket", "/file"].filter(t => names.readSent(t) === null)).toEqual([]);

  const all = [...places, "pop-up"];
  expect(all.map(t => `${t} ${names.readTold(t) ?? "none"}`)).toEqual(all.map(t => `${t} ${named}`));
  const requests = [...all.filter(t => t !== "shared-worker").flatMap(t => [`/${t}`, `/told/${t}`]), "/socket", "/file"];
  expect(requests.map(t => `${t} ${names.readSent(t) ?? "none"}`)).toEqual(requests.map(t => `${t} ${named}`));
  expect(names.brandHints).toHaveLength(1);
  expect(names.brandHints[0]).toContain(`"Chromium";v="${major ?? "none"}"`);
  const hints = JSON.stringify(await names.runAsync("navigator.userAgentData.getHighEntropyValues([\"fullVersionList\"])"));
  expect(hints).toContain(`{"brand":"Chromium","version":"${engine}"}`);
  expect(`${hints} ${names.brandHints.join(" ")}`).not.toMatch(/Electron|Browser/);
  const own = [await mainProcess.window.evaluate(() => navigator.userAgent), await mainProcess.application.evaluate(({ session }) => session.defaultSession.getUserAgent())];
  expect(own).toEqual([expect.stringContaining(" Electron/"), expect.stringContaining(" Electron/")]);
  await mainProcess.checkpointAsync("web-view-browser-name");
});

test.describe("where a Linux system's locale names no language", () => {
  test.use({ mainProcessEnvironment: process.platform === "linux" ? { LANG: "C.UTF-8", LC_ALL: "C.UTF-8", LANGUAGE: "" } : {} });

  test("a page's languages are language tags that sites can format with", async ({ mainProcess }) => {
    await using names = await WebViewBrowserNameFixture.openAsync(mainProcess);

    const languages = await names.runAsync("navigator.languages");
    expect(await names.runAsync("Intl.getCanonicalLocales(navigator.languages)")).toEqual(languages);
    expect(languages).toEqual(process.platform === "linux" ? ["en-US", "en"] : expect.arrayContaining([expect.any(String)]));
  });
});
