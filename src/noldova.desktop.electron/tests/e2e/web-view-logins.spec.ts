/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import { expect, test as base } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { WebViewLocalFixture } from "./fixtures/web-view-local.fixture.ts";
import { WebViewLoginsFixture } from "./fixtures/web-view-logins.fixture.ts";

const test = base.extend<{ local: WebViewLocalFixture; logins: WebViewLoginsFixture; permissionsModule: string | null }>({
  permissionsModule: [null, { option: true }],
  mainProcessArguments: async ({ permissionsModule }, use) => {
    await BuildVariantFixture.changeProductAsync(t => JSON.stringify({ ...JSON.parse(t), browserModule: "pages", ...permissionsModule === null ? {} : { permissionsModule } }));
    await use(WebViewLocalFixture.NETWORK_ARGUMENTS);
  },
  local: async ({ mainProcess }, use) => {
    await using local = await WebViewLocalFixture.openAsync(mainProcess);
    await use(local);
  },
  logins: async ({ mainProcess, local }, use) => {
    await local.openForPersonAsync(`${local.siteOrigin}/`);
    await expect(local.view).toHaveText("Site");
    await using logins = await WebViewLoginsFixture.openAsync(mainProcess);
    await use(logins);
  }
});

test("an address with a name and password signs in however the view gets there, and nothing the app tells or keeps holds them", async ({ local, logins, mainProcess }) => {
  const expectShownAsync = async (path: string): Promise<void> => {
    await expect(local.view).toHaveAttribute("data-address", logins.shown(path));
    await expect.poll(() => local.runAsync("document.body.textContent"), path).toBe("Signed in");
  };
  const showSiteAsync = async (): Promise<void> => {
    await local.openForPersonAsync(`${local.siteOrigin}/`);
    await expect(local.view).toHaveText("Site");
  };
  expect(await local.openForPersonAsync(logins.whole("/typed"))).toMatchObject({ kind: "Started" });
  await expectShownAsync("/typed");
  await local.actForPersonAsync("Reload");
  await expect.poll(() => logins.readEntered().filter(t => t === "/typed").length).toBe(2);
  await showSiteAsync();
  await local.actForPersonAsync("Back");
  await expectShownAsync("/typed");
  for (const [path, script] of [
    ["/script", `location.href = "${logins.whole("/script")}"`],
    ["/redirect", `location.href = "/to?" + encodeURIComponent("${logins.whole("/redirect")}")`],
    ["/link", `const link = document.createElement("a"); link.href = "${logins.whole("/link")}"; document.body.append(link); link.click()`]
  ] as const) {
    await showSiteAsync();
    await local.runAsync(`void setTimeout(() => { ${script}; })`);
    await expectShownAsync(path);
  }
  await showSiteAsync();
  expect(await local.readPictureAsync(logins.whole("/picture.svg"))).toBe("blocked");
  await local.runAsync(`(() => { const frame = document.createElement("iframe"); frame.src = "${logins.whole("/frame")}"; document.body.append(frame); })()`);
  await local.openPopUpAsync(logins.whole("/pop-up"));
  await expect.poll(() => logins.readEntered()).toContain("/pop-up");
  expect(logins.readEntered().filter(t => t === "/picture.svg" || t === "/frame")).toEqual([]);
  await local.closePopUpAsync();
  await local.askForNewTabAsync(`window.open("${logins.whole("/new-tab")}")`);
  await expect(local.newTab).toHaveAttribute("data-address", logins.shown("/new-tab"));
  await expect.poll(() => local.runInNewTabAsync("document.body.textContent")).toBe("Signed in");

  const told = await logins.readToldAsync();
  expect(told.filter(t => t.includes("/typed")).length).toBeGreaterThan(0);
  expect(told.filter(t => t.includes(WebViewLoginsFixture.PASSWORD) || t.includes(WebViewLoginsFixture.NAME))).toEqual([]);
  expect(await logins.readLogsAsync()).not.toContain(WebViewLoginsFixture.PASSWORD);
  mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/);
  await mainProcess.checkpointAsync("web-view-logins");
});

test("a wrong password shows the site's own answer", async ({ local, logins }) => {
  await local.openForPersonAsync(logins.whole("/typed", "wrong-secret"));

  await expect.poll(() => local.runAsync("document.body.textContent")).toBe("Locked");
  expect(logins.takeEntered()).toEqual([]);
  expect((await logins.readToldAsync()).filter(t => t.includes("wrong-secret"))).toEqual([]);
});

test("the engine's warning about a page that can't open holds no password", async ({ local, logins, mainProcess }) => {
  await local.openForPersonAsync(logins.whole("/broken"));

  const isWarned = (text: string): boolean => text.includes(`Failed to load URL: ${logins.shown("/broken")} with error: `);
  await expect.poll(() => mainProcess.failures.some(isWarned)).toBe(true);
  expect(mainProcess.failures.filter(t => t.includes(WebViewLoginsFixture.PASSWORD))).toEqual([]);
  mainProcess.acceptFailures(/Failed to load URL: \S+\/broken with error: |--trace-warnings/);
});

test("a link with a name and password from another app signs in", async ({ local, logins, mainProcess }) => {
  await mainProcess.launchLinkAgainAsync(logins.whole("/handed"));

  await expect(mainProcess.window.getByRole("tab", { name: logins.whole("/handed"), exact: true })).toBeVisible();
  await expect(local.view.last()).toHaveAttribute("data-view", /./);
  await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", { publicOrigins: [local.siteOrigin] });
  expect(await local.openFromLaunchAsync(logins.whole("/handed"))).toMatchObject({ kind: "Started" });
  await expect.poll(() => logins.readEntered()).toContain("/handed");
});

test.describe("an app with agents", () => {
  test.use({ permissionsModule: "notes" });

  test("refuses an address with a name and password", async ({ local, logins }) => {
    expect(await local.openForPersonAsync(logins.whole("/typed"))).toMatchObject({ kind: "Refused" });
    await local.refuseAsync(`location.href = "${logins.whole("/script")}"`);
    expect(await local.readPictureAsync(logins.whole("/picture.svg"))).toBe("blocked");
    expect(logins.takeEntered()).toEqual([]);
  });
});
