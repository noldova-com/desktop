/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { DeveloperToolsFixture } from "./fixtures/developer-tools.fixture.ts";
import { expect, test as base } from "./fixtures/main-process-test.fixture.ts";
import { WebViewLocalFixture } from "./fixtures/web-view-local.fixture.ts";
import { WebViewLoginsFixture } from "./fixtures/web-view-logins.fixture.ts";
import { WebViewSessionsFixture } from "./fixtures/web-view-sessions.fixture.ts";
import { WebViewSignInsFixture } from "./fixtures/web-view-sign-ins.fixture.ts";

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
  expect(told.filter(t => WebViewLoginsFixture.findHeld(t).length > 0)).toEqual([]);
  expect(WebViewLoginsFixture.findHeld(await logins.readLogsAsync())).toEqual([]);
  mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/);
  await mainProcess.checkpointAsync("web-view-logins");
});

test("what the engine's protocol tells a module and what an icon is asked for with hold no name and password", async ({ local, logins }) => {
  await logins.watchRequestsAsync();
  await local.openForPersonAsync(logins.whole("/noted"));
  await expect(local.view).toHaveAttribute("data-address", logins.shown("/noted"));
  await expect.poll(() => local.runAsync("document.body.textContent")).toBe("Signed in");
  await expect.poll(async () => (await logins.readProtocolAsync()).at(-1)).toContain(`Panel at ${logins.shown("/noted")} today`);
  await expect.poll(async () => (await logins.readProtocolAsync()).filter(t => t.startsWith("Network.requestWillBeSentExtraInfo ")).length).toBeGreaterThan(0);

  await local.openForPersonAsync(logins.whole("/iconed"));
  await expect.poll(() => logins.readIcons()).toEqual(["/icon-other.png without a sign-in", "/icon-own.png without a sign-in"]);

  const protocol = await logins.readProtocolAsync();
  for (const [method, path] of [["Page.frameNavigated ", "/noted"], ["Network.requestWillBeSent ", "/noted"], ["Page.frameNavigated ", "/iconed"], ["history ", "/iconed"]] as const)
    expect(protocol.filter(t => t.startsWith(method) && t.includes(logins.shown(path))).length, `${method}${path}`).toBeGreaterThan(0);
  expect(protocol.filter(t => WebViewLoginsFixture.findHeld(t).length > 0)).toEqual([]);
  expect((await logins.readToldAsync()).filter(t => WebViewLoginsFixture.findHeld(t).length > 0)).toEqual([]);
});

test("a link of the developer tools holds no name and password", async ({ logins, mainProcess }) => {
  const tools = new DeveloperToolsFixture(mainProcess);
  const window = mainProcess.window;
  await CommandSearchFixture.searchAsync(window, "Open the inspecting page");
  await window.keyboard.press("Enter");
  const view = window.locator("[data-fixture-content=pages-page-inspecting] ~ [data-fixture-content=pages-view-0]");
  await expect(view).toHaveAttribute("data-view", /./);
  await expect.poll(async () => await tools.openAsync(await view.getAttribute("data-view") ?? String.empty)).toBe(true);
  await tools.waitUntilOpenAsync();

  expect(await tools.pressLinksAsync([logins.whole("/tools-link"), logins.shown("/plain-link")])).toBe(true);

  const readAsync = async (): Promise<readonly string[]> => (await logins.readToldAsync()).filter(t => t.includes("NewWindowRequested"));
  await expect.poll(async () => (await readAsync()).length).toBe(2);
  const asked = await readAsync();
  expect([logins.shown("/tools-link"), logins.shown("/plain-link")].map((t, index) => asked[index]?.includes(`"${t}"`))).toEqual([true, true]);
  expect(asked.filter(t => WebViewLoginsFixture.findHeld(t).length > 0)).toEqual([]);
});

test("a wrong password asks for another, and a cancel shows the site's own answer", async ({ local, logins, mainProcess }) => {
  await using signIns = await WebViewSignInsFixture.openAsync(mainProcess);
  await local.openForPersonAsync(logins.whole("/typed", "wrong-secret"));
  await signIns.expectAskedAsync(new URL(logins.shown("/")).host, "site open first");
  await signIns.cancelAsync();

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

  await expect(mainProcess.window.getByRole("tab", { name: logins.shown("/handed"), exact: true })).toBeVisible();
  await expect(local.view.last()).toHaveAttribute("data-view", /./);
  await logins.allowAsync();
  expect(logins.readEntered()).not.toContain("/handed");
  const page = mainProcess.window.locator("nol-pages-page").filter({ has: mainProcess.window.locator("[data-fixture-content^=pages-page-link-]") });
  await page.locator("[data-fixture-button=pages-open-handed]").dispatchEvent("click");

  await expect.poll(() => logins.readEntered()).toContain("/handed");
  await expect(local.view.last()).toHaveAttribute("data-address", logins.shown("/handed"));
  expect(WebViewLoginsFixture.findHeld(await mainProcess.window.content())).toEqual([]);
  expect((await logins.readToldAsync()).filter(t => WebViewLoginsFixture.findHeld(t).length > 0)).toEqual([]);
  await expect.poll(() => logins.readStoredAsync(), "The saved layout names the tab.").toContain(logins.shown("/handed"));
  expect(WebViewLoginsFixture.findHeld(await logins.readStoredAsync())).toEqual([]);
  expect(WebViewLoginsFixture.findHeld(await logins.readLogsAsync())).toEqual([]);
});

test("two views that open one address with two accounts sign in with their own ones", async ({ local, logins }) => {
  const { NAME, OTHER_NAME, OTHER_PASSWORD, PASSWORD } = WebViewLoginsFixture;
  for (const [path, accounts] of [["/account", [[NAME, PASSWORD], [OTHER_NAME, OTHER_PASSWORD]]], ["/account-again", [[OTHER_NAME, OTHER_PASSWORD], [NAME, PASSWORD]]]] as const) {
    const [first, second] = [accounts[0], accounts[1]];
    await local.openForPersonInBothAsync(logins.whole(path, first[1], first[0]), logins.whole(path, second[1], second[0]));

    await expect.poll(() => local.runAsync("document.body.textContent"), path).toBe(first[0]);
    await expect.poll(() => local.runInNewTabAsync("document.body.textContent"), path).toBe(second[0]);
  }
});

test("neither a page's title, a view's history nor the session kept for the next start holds a name and password, and a restart asks for them again", async ({ mainProcess }) => {
  const sessions = await WebViewSessionsFixture.startAsync(mainProcess);
  try {
    await using logins = await WebViewLoginsFixture.openAsync(mainProcess);
    await using signIns = await WebViewSignInsFixture.openAsync(mainProcess);
    await sessions.standInAsync();
    await sessions.showTwoPagesAsync();
    await logins.allowAsync();
    const title = `Panel at ${logins.shown("/noted")} today`;

    await sessions.typeAsync(logins.whole("/noted"));
    await expect(sessions.title).toHaveText(title);
    expect(WebViewLoginsFixture.findHeld(WebViewLoginsFixture.decode(JSON.stringify(await logins.readEngineHistoryAsync(0)))), "The engine itself holds them.").toHaveLength(2);
    await sessions.typeAsync(logins.whole("/account"));
    await expect(sessions.title).toHaveText("Account");
    await expect.poll(() => logins.readKeptAsync(sessions)).toContain("/account");
    const kept = await logins.readKeptAsync(sessions);
    expect(kept).toContain(title);
    expect(WebViewLoginsFixture.findHeld(kept)).toEqual([]);

    await sessions.copyAsync("Account", new URL(logins.shown("/")).origin);
    const copied = await logins.readEngineHistoryAsync(2);
    expect(copied.map(t => t.url)).toContain(logins.shown("/noted"));
    expect(WebViewLoginsFixture.findHeld(WebViewLoginsFixture.decode(JSON.stringify(copied)))).toEqual([]);
    expect((await logins.readToldAsync()).filter(t => WebViewLoginsFixture.findHeld(t).length > 0)).toEqual([]);

    await mainProcess.window.getByRole("tab", { name: "Copied page" }).click({ button: "middle" });
    await expect(mainProcess.window.getByRole("tab", { name: "Copied page" })).toHaveCount(0);
    await expect(sessions.title).toHaveText("Account");
    await mainProcess.reopenAsync();
    await sessions.waitForViewsAsync();
    await logins.listenAsync();
    await logins.allowAsync();
    logins.takeEntered();
    await sessions.openAsync(logins.shown("/account"), true);
    await signIns.expectAskedAsync(new URL(logins.shown("/")).host, "site open first");
    await signIns.cancelAsync();
    await expect(sessions.title).toHaveText("Locked");
    expect((await logins.readEngineHistoryAsync(0)).map(t => new URL(t.url).pathname)).toEqual(["/first", "/second", "/noted", "/account"]);
    expect(WebViewLoginsFixture.findHeld(WebViewLoginsFixture.decode(JSON.stringify(await logins.readEngineHistoryAsync(0))))).toEqual([]);
    expect(logins.takeEntered()).toEqual([]);

    await sessions.typeAsync(logins.whole("/noted"));
    await expect(sessions.title).toHaveText(title);
    expect((await logins.readToldAsync()).filter(t => WebViewLoginsFixture.findHeld(t).length > 0)).toEqual([]);
    expect(WebViewLoginsFixture.findHeld(await logins.readLogsAsync())).toEqual([]);
  }
  finally {
    await sessions.stopAsync();
  }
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
