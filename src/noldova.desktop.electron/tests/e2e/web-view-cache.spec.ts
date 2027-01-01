/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import { LockedCookiesFixture } from "./fixtures/locked-cookies.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { WebViewCacheFixture } from "./fixtures/web-view-cache.fixture.ts";
import { WebViewSessionsFixture } from "./fixtures/web-view-sessions.fixture.ts";

const temporary = /The sites of module "pages" open without their saved sign-ins, which this start can't decrypt\. Nothing they save is kept\./u;

test.describe("the HTTP cache of web views", () => {
  test.use({ mainProcessArguments: WebViewCacheFixture.ARGUMENTS });

  test("answers a file a page asks for again, also after a restart, and each site on its own", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);

    expect([await cache.fetchAsync("/file"), await cache.fetchAsync("/file"), await cache.fetchAsync("/file")]).toEqual(["200 4", "200 4", "200 4"]);
    expect(cache.takeAsked()).toEqual(["GET /file"]);

    await mainProcess.reopenAsync();
    await cache.showAsync(WebViewCacheFixture.SITE);
    expect(await cache.fetchAsync("/file")).toBe("200 4");
    expect(cache.takeAsked()).toEqual([]);

    await cache.showAsync(WebViewCacheFixture.OTHER_SITE);
    expect(await cache.fetchAsync("/file")).toBe("200 4");
    expect(cache.takeAsked()).toEqual(["GET /file"]);
  });

  test("answers a redirect a page asks for again, and the file it leads to, from the kept ones", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);

    expect([await cache.fetchAsync("/moved"), await cache.fetchAsync("/moved"), await cache.fetchAsync("/moved"), await cache.fetchAsync("/file")]).toEqual(["200 4", "200 4", "200 4", "200 4"]);

    expect(cache.takeAsked()).toEqual(["GET /moved", "GET /file"]);
  });

  test("starts empty after the app ended without a quit", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);
    await cache.fetchAsync("/file");

    await cache.restartAsUnfinishedAsync();
    await cache.showAsync(WebViewCacheFixture.SITE);

    expect(await cache.fetchAsync("/file")).toBe("200 4");
    expect(cache.takeAsked()).toEqual(["GET /file", "GET /file"]);
  });

  test("asks for the whole file after a page cut it off, also after a restart", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);

    await cache.cutOffAsync("/held");
    expect(await cache.fetchAsync("/held")).toBe("200 200000");
    await cache.cutOffAsync("/held-later");
    await mainProcess.reopenAsync();
    await cache.showAsync(WebViewCacheFixture.SITE);
    expect(await cache.fetchAsync("/held-later")).toBe("200 200000");

    expect(cache.takeAsked()).toEqual(["GET /held", "GET /held", "GET /held-later", "GET /held-later"]);
  });

  test("answers no address with the kept file of another one, whatever the site says of its parameters", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);

    await cache.fetchAsync("/varied?a");
    await cache.fetchAsync("/varied?b");

    expect(cache.takeAsked()).toEqual(["GET /varied?a", "GET /varied?b"]);
  });

  test("lets a second request for an address go to the site while the first one still runs", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);

    const first = cache.fetchAsync("/held");
    await expect.poll(() => cache.heldCount).toBe(1);
    expect(await cache.fetchAsync("/held")).toBe("200 200000");
    cache.release();

    expect(await first).toBe("200 200000");
    expect(cache.takeAsked()).toEqual(["GET /held", "GET /held"]);
  });

  test("gives a file whole after a page gave up on the site's word that it is unchanged", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);
    await cache.fetchAsync("/check-late");

    await cache.giveUpAsync("/check-late");
    cache.release();

    expect(await cache.fetchAsync("/check-late")).toBe("200 4");
  });

  test("keeps a file while its site can't be reached, and asks only whether it changed once the site is back", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);
    await cache.fetchAsync("/check");

    const startAsync = await cache.stopAsync();
    const without = await cache.fetchAsync("/check");
    await startAsync();

    expect([without, await cache.fetchAsync("/check")]).toEqual(["failed", "200 4"]);
    expect(cache.takeAsked()).toEqual(["GET /check", "GET /check \"one\""]);
  });

  test("keeps a site's files when a page asks for one only if it is kept, and it isn't", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);
    await cache.fetchAsync("/file");

    expect(await cache.fetchAsync("/check", { cache: "only-if-cached", mode: "same-origin" })).toBe("failed");

    expect([await cache.fetchAsync("/file"), await cache.fetchAsync("/check")]).toEqual(["200 4", "200 4"]);
    expect(cache.takeAsked()).toEqual(["GET /file", "GET /check"]);
  });

  test("asks for the whole file after a cut-off one, whatever else a page asked of it in between", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);

    await cache.cutOffAsync("/held");
    await cache.fetchAsync("/held", { method: "HEAD" });
    await cache.fetchAsync("/held", { headers: { "if-none-match": "\"one\"" } });

    expect(await cache.fetchAsync("/held")).toBe("200 200000");
    expect(cache.takeAsked()).toEqual(["GET /held", "HEAD /held", "GET /held \"one\"", "GET /held"]);
  });

  test("asks for the whole file under each of two sites whose pages cut it off", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);

    await cache.cutOffAsync("/held-twice");
    await cache.showAsync(WebViewCacheFixture.OTHER_SITE);
    await cache.cutOffAsync("/held-twice");
    const other = await cache.fetchAsync("/held-twice");
    await cache.showAsync(WebViewCacheFixture.SITE);

    expect([other, await cache.fetchAsync("/held-twice")]).toEqual(["200 200000", "200 200000"]);
    expect(cache.takeAsked()).toEqual(Array.from({ length: 4 }, () => "GET /held-twice"));
  });

  test("asks for the whole file at once after its site ended the connection", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);

    expect([await cache.fetchAsync("/broken"), await cache.fetchAsync("/broken")]).toEqual(["failed", "200 200000"]);
    expect(cache.takeAsked()).toEqual(["GET /broken", "GET /broken"]);
  });

  test("keeps no answer of an address on this computer, also when the view may open it", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);
    await cache.showAsync(WebViewCacheFixture.LOCAL_SITE);

    expect([await cache.fetchAsync("/file", {}, WebViewCacheFixture.LOCAL_SITE), await cache.fetchAsync("/file", {}, WebViewCacheFixture.LOCAL_SITE)]).toEqual(["200 4", "200 4"]);
    expect(cache.takeAsked()).toEqual(["GET /file", "GET /file"]);
  });

  test("gives no profile another one's files", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);
    await cache.fetchAsync("/file");
    await cache.closePageAsync("Page");

    await cache.openPageAsync("Open the other profile's page");
    expect(await cache.fetchAsync("/file")).toBe("200 4");
    expect(cache.takeAsked()).toEqual(["GET /file", "GET /file"]);

    await cache.closePageAsync("Other profile's page");
    await cache.openPageAsync("Open the page");
    expect(await cache.fetchAsync("/file")).toBe("200 4");
    expect(cache.takeAsked()).toEqual([]);
  });

  test("keeps no file of a profile that was cleared", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);
    await cache.fetchAsync("/file");

    await cache.clearProfileAsync();

    expect(await cache.fetchAsync("/file")).toBe("200 4");
    expect(cache.takeAsked()).toEqual(["GET /file", "GET /file"]);
  });

  test("keeps the cookies of a profile whose saved files alone were cleared, and none of the files", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);
    await cache.saveCookieAsync();
    await cache.fetchAsync("/file");

    await cache.clearFilesAsync();

    expect([await cache.fetchAsync("/file"), await cache.readCookieAsync()]).toEqual(["200 4", "saved=yes"]);
    expect(cache.takeAsked()).toEqual(["GET /file", "GET /file"]);
  });

  test("keeps no file of a site that was cleared, and leaves the other sites' files", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);
    await cache.fetchAsync("/file");
    await cache.fetchAsync("/other", {}, WebViewCacheFixture.OTHER_SITE);

    await cache.clearSiteAsync(WebViewCacheFixture.SITE);

    expect([await cache.fetchAsync("/file"), await cache.fetchAsync("/other", {}, WebViewCacheFixture.OTHER_SITE)]).toEqual(["200 4", "200 4"]);
    expect(cache.takeAsked()).toEqual(["GET /file", "GET /other", "GET /file"]);
  });

  for (const [kind, clearAsync] of [["profile that was cleared", (t: WebViewCacheFixture) => t.clearProfileAsync()], ["profile whose saved files alone were cleared", (t: WebViewCacheFixture) => t.clearFilesAsync()],
    ["site that was cleared", (t: WebViewCacheFixture) => t.clearSiteAsync(WebViewCacheFixture.SITE)]] as const)
    test(`keeps no compiled script of a ${kind}`, async ({ mainProcess }) => {
      await using cache = await WebViewCacheFixture.openAsync(mainProcess);
      const folder = await cache.locateDataAsync();
      await cache.runScriptAsync("/script-one");
      await mainProcess.restartAsync(async () => {
        expect((await WebViewCacheFixture.findCompiledAsync(folder, "/script-one")).length).toBeGreaterThan(0);
      });
      await cache.showAsync(WebViewCacheFixture.SITE);

      await clearAsync(cache);

      await mainProcess.restartAsync(async () => {
        expect(await WebViewCacheFixture.findCompiledAsync(folder, "/script-one")).toEqual([]);
      });
    });

  test("stays within its size", async ({ mainProcess }) => {
    test.skip(process.platform === "win32", "On Windows the engine starts to keep the size only about five and a half minutes after the cache opens.");
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);

    for (let index = 0; index < 60; index++)
      expect(await cache.fetchAsync(`/large-${index}`)).toBe("200 2000000");

    await expect.poll(() => cache.readSizeAsync()).toBeLessThanOrEqual(100_000_000);
    expect(await cache.readSizeAsync()).toBeGreaterThan(50_000_000);
  });

  test("leaves no files of a profile that isn't kept", async ({ mainProcess }) => {
    test.skip(process.platform === "win32", "On Windows every profile is kept.");
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);
    const cookies = await LockedCookiesFixture.prepareAsync(mainProcess, WebViewCacheFixture.countAsPublicAsync);
    await cache.saveCookieAsync();
    const folder = await cache.locateDataAsync();
    await cache.fetchAsync("/kept-file");
    await mainProcess.restartAsync(async () => {
      expect((await WebViewCacheFixture.findNamingAsync(folder, "/kept-file")).length).toBeGreaterThan(0);
      cookies.lock();
    });
    await cache.showAsync(WebViewCacheFixture.SITE);
    cache.takeAsked();

    expect([await cache.fetchAsync("/passing-file"), await cache.fetchAsync("/passing-file")]).toEqual(["200 4", "200 4"]);
    expect(cache.takeAsked()).toEqual(["GET /passing-file"]);
    const expectWarningAsync = (): Promise<void> => expect.poll(() => mainProcess.acceptFailures(temporary).length).toBeGreaterThan(0);
    await expectWarningAsync();

    await mainProcess.restartAsync(async () => {
      expect(await WebViewCacheFixture.findNamingAsync(folder, "/passing-file")).toEqual([]);
    });
    await expectWarningAsync();
    mainProcess.acceptFailures(/This system protects no secrets, so no web view's session is kept for the next start\./u);
  });

  test("keeps no answer of a site whose name now leads to the person's network, and drops the site's kept ones with it", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);
    await cache.fetchAsync("/file");

    await cache.moveAsync(WebViewCacheFixture.SITE, true);
    expect([await cache.fetchAsync("/other"), await cache.fetchAsync("/other")]).toEqual(["200 4", "200 4"]);
    await cache.moveAsync(WebViewCacheFixture.SITE, false);
    await mainProcess.reopenAsync();
    await cache.showAsync(WebViewCacheFixture.SITE);

    expect([await cache.fetchAsync("/other"), await cache.fetchAsync("/file")]).toEqual(["200 4", "200 4"]);
    expect(cache.takeAsked()).toEqual(["GET /file", "GET /other", "GET /other", "GET /other", "GET /file"]);
  });
});

test.describe("the HTTP cache of web views in an app with agents", () => {
  test.use({
    mainProcessArguments: async ({}, use) => {
      await BuildVariantFixture.changeProductAsync(t => JSON.stringify({ ...JSON.parse(t), permissionsModule: "notes" }));
      await use(WebViewCacheFixture.ARGUMENTS);
    }
  });

  test("keeps no answer the address check refused, and drops the site's kept ones with it", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);
    await cache.fetchAsync("/file");

    await cache.moveAsync(WebViewCacheFixture.SITE, true);
    expect(await cache.fetchAsync("/refused")).toBe("failed");
    await cache.moveAsync(WebViewCacheFixture.SITE, false);

    expect([await cache.fetchAsync("/refused", { cache: "only-if-cached", mode: "same-origin" }), await cache.fetchAsync("/refused"), await cache.fetchAsync("/file")])
      .toEqual(["failed", "200 4", "200 4"]);
    expect(cache.takeAsked().filter(t => t === "GET /file")).toHaveLength(2);
  });

  test("keeps nothing of a refused answer while a second request for its address waits for its own", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);

    const first = cache.fetchAsync("/late");
    await expect.poll(() => cache.heldCount).toBe(1);
    const second = cache.fetchAsync("/late");
    await expect.poll(() => cache.heldCount).toBe(2);
    await cache.moveAsync(WebViewCacheFixture.SITE, true);
    cache.release(1);
    expect(await first).toBe("failed");
    await cache.moveAsync(WebViewCacheFixture.SITE, false);
    cache.release();

    expect([await second, await cache.fetchAsync("/late")]).toEqual(["200 4", "200 4"]);
    expect(cache.takeAsked()).toEqual(["GET /late", "GET /late", "GET /late"]);
  });

  test("asks for the whole file again after its download was refused while it ran", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);

    await cache.moveAsync(WebViewCacheFixture.SITE, true);
    expect(await cache.fetchAsync("/held")).toBe("failed");
    await cache.downloadAsync("/file");
    await cache.moveAsync(WebViewCacheFixture.SITE, false);

    expect([await cache.fetchAsync("/held"), await cache.fetchAsync("/file", { cache: "only-if-cached", mode: "same-origin" }), await cache.fetchAsync("/file")])
      .toEqual(["200 200000", "failed", "200 4"]);
    expect(cache.takeAsked()).toEqual(["GET /held", "GET /file", "GET /held", "GET /file"]);
  });

  test("drops a kept file when a part of it is refused", async ({ mainProcess }) => {
    await using cache = await WebViewCacheFixture.openAsync(mainProcess);
    await cache.fetchAsync("/file");

    await cache.moveAsync(WebViewCacheFixture.SITE, true);
    expect(await cache.fetchAsync("/file", { headers: { range: "bytes=0-1" } })).toBe("failed");
    await cache.moveAsync(WebViewCacheFixture.SITE, false);

    expect(await cache.fetchAsync("/file")).toBe("200 4");
    expect(cache.takeAsked()).toEqual(["GET /file", "GET /file bytes=0-1", "GET /file"]);
  });
});

test.describe("the HTTP cache of web views that keep their session", () => {
  test.use({ mainProcessArguments: [...WebViewCacheFixture.ARGUMENTS, ...process.platform === "linux" ? ["--password-store=gnome-libsecret"] : []] });

  test("an address a person types on top of the kept pages shows what the site has now, not the stored page or its stored files", async ({ mainProcess }) => {
    const sessions = await WebViewSessionsFixture.startAsync(mainProcess);
    try {
      await using cache = await WebViewCacheFixture.openAsync(mainProcess);
      if (process.platform === "linux" && !await sessions.isProtectedAsync())
        await mainProcess.prepareStartsAsync(async t => {
          await WebViewCacheFixture.countAsPublicAsync(t);
          await WebViewSessionsFixture.protectAsync(t);
        });
      await cache.closePageAsync("Page");
      await cache.openPageAsync("Open the keeping page");
      await cache.goAsync(WebViewCacheFixture.SITE, "/edition");
      await cache.expectTitleAsync("Edition 1 with part 1");
      await cache.showAsync(WebViewCacheFixture.OTHER_SITE);
      await expect.poll(() => sessions.listAsync()).toHaveLength(1);
      await mainProcess.reopenAsync();

      await cache.typeOverRefusedPagesAsync(WebViewCacheFixture.SITE, "/edition");

      await cache.expectTitleAsync("Edition 2 with part 2");
      expect(await sessions.readPagesAsync(0, ["http://"])).toEqual(["/page", "/edition", "/page", "/edition"]);
      await cache.goAsync(WebViewCacheFixture.SITE, "/page");
      await cache.expectTitleAsync(WebViewCacheFixture.SITE);
      expect(await cache.readStoredAsync("/edition-part")).toBe("document.title += \" with part 2\";");
      expect(cache.takeAsked()).toEqual(["GET /edition", "GET /edition-part", "GET /edition", "GET /edition-part"]);
      expect(mainProcess.acceptFailures(/did not restore its kept session, as its page is not one the view may open now\./u)).toHaveLength(1);
    }
    finally {
      await sessions.stopAsync();
    }
  });
});
