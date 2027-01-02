/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { expect, test as base } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { WebViewLocalFixture } from "./fixtures/web-view-local.fixture.ts";
import { WebViewLoginsFixture } from "./fixtures/web-view-logins.fixture.ts";
import { WebViewSignInsFixture } from "./fixtures/web-view-sign-ins.fixture.ts";

const test = base.extend<{ local: WebViewLocalFixture; logins: WebViewLoginsFixture; signIns: WebViewSignInsFixture; permissionsModule: string | null }>({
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
  },
  signIns: async ({ mainProcess }, use) => {
    await using signIns = await WebViewSignInsFixture.openAsync(mainProcess);
    await use(signIns);
  }
});

const countAsked = (told: readonly string[]): number => told.filter(t => t.includes("SignInRequested")).length;

test("a page asks for a name and password, and the engine keeps them in memory for that profile alone", async ({ local, logins, signIns, mainProcess }) => {
  const host = new URL(logins.shown("/")).host;
  const readBodyAsync = (): Promise<unknown> => local.runAsync("document.body.textContent");

  await local.openForPersonAsync(logins.shown("/panel"));
  await signIns.expectAskedAsync(host, "site open first");
  await signIns.signInAsync("wrong");
  await signIns.expectAskedAsync(host, "site open again");
  await signIns.signInAsync();
  await expect.poll(readBodyAsync).toBe("Signed in");
  await expect(signIns.questions).toHaveCount(0);
  await local.openForPersonAsync(logins.shown("/account"));
  await expect.poll(readBodyAsync).toBe(WebViewLoginsFixture.NAME);
  expect(countAsked(await logins.readToldAsync())).toBe(2);

  await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.clear", "main");
  await local.openForPersonAsync(logins.shown("/account"));
  await signIns.expectAskedAsync(host, "site open first");
  await signIns.cancelAsync();
  await expect.poll(readBodyAsync).toBe("Locked");
  await local.actForPersonAsync("Reload");
  await signIns.expectAskedAsync(host, "site open first");
  await local.openForPersonAsync(`${local.siteOrigin}/`);
  await expect(signIns.questions).toHaveCount(0);
  await expect(local.view).toHaveText("Site");
  await local.openForPersonAsync(logins.shown("/account"));
  await signIns.expectAskedAsync(host, "site open first");
  await signIns.signInAsync();
  await expect.poll(readBodyAsync).toBe(WebViewLoginsFixture.NAME);

  expect(WebViewLoginsFixture.findHeld((await logins.readToldAsync()).join("\n"))).toEqual([]);
  expect(WebViewLoginsFixture.findHeld(await logins.readStoredAsync())).toEqual([]);
  expect(WebViewLoginsFixture.findHeld(await logins.readLogsAsync())).toEqual([]);
  await CommandSearchFixture.searchAsync(mainProcess.window, "Open the other profile's page");
  await mainProcess.window.keyboard.press("Enter");
  const other = mainProcess.window.locator("[data-fixture-content='pages-page-other'] ~ [data-fixture-content=pages-view-0]");
  await expect(other).toHaveAttribute("data-view", /./);
  await logins.allowAsync();
  await PageBridgeFixture.evaluateAsync(mainProcess.window, (bridge, [id, address]) => bridge.navigateWebView("pages", id, address, false, true, false, true),
    [String(await other.getAttribute("data-view")), logins.shown("/account")] as const);
  await signIns.expectAskedAsync(host, "site open first");
  await mainProcess.checkpointAsync("web-view-sign-ins");
});

test("a page's own parts ask, and another site's frame and other requests are refused", async ({ local, logins, signIns, mainProcess }) => {
  const page = logins.shown("/open");
  const host = new URL(page).host;
  const other = logins.onOtherHost("/");
  const openFrameAsync = (path: string): Promise<unknown> =>
    local.runAsync(`new Promise(resolve => { const frame = document.createElement("iframe"); frame.onload = () => resolve("loaded"); frame.src = "${other}${path}"; document.body.append(frame); })`);
  await local.openForPersonAsync(page);
  await expect(local.view).toHaveText("Open");

  expect(await local.runAsync(`fetch("${other}request", { mode: "no-cors", credentials: "include" }).then(t => t.type)`)).toBe("opaque");
  expect(countAsked(await logins.readToldAsync())).toBe(0);
  expect(await openFrameAsync("frame")).toBe("loaded");
  expect(countAsked(await logins.readToldAsync())).toBe(0);
  const shown = local.readPictureAsync(logins.shown("/own.svg"));
  await signIns.expectAskedAsync(host, "site open first");
  await signIns.signInAsync();
  expect(await shown).toBe("shown");

  expect(logins.takeEntered()).toEqual(["/own.svg"]);
  const framed = openFrameAsync("held");
  await expect.poll(() => logins.countHeld()).toBe(1);
  await local.openForPersonAsync(`${other}held`);
  await expect.poll(() => logins.countHeld()).toBe(2);
  logins.refuseFirstHeld();
  expect(await framed).toBe("loaded");
  expect(countAsked(await logins.readToldAsync())).toBe(1);
  logins.refuseFirstHeld();
  await signIns.expectAskedAsync(new URL(other).host, "site open first");
  await signIns.cancelAsync();
  await expect(local.view).toHaveText("Locked");
  expect(countAsked(await logins.readToldAsync())).toBe(2);
  await mainProcess.checkpointAsync("web-view-sign-in-parts");
});

test("a page that leads to another host asks with that host's name", async ({ local, logins, signIns, mainProcess }) => {
  await local.openForPersonAsync(logins.shown("/moved"));

  await signIns.expectAskedAsync(new URL(logins.onOtherHost("/")).host, "site open first");
  await signIns.signInAsync();

  await expect(local.view).toHaveAttribute("data-address", logins.onOtherHost("/panel"));
  expect(await local.runAsync("document.body.textContent")).toBe("Signed in");
  expect(logins.takeEntered()).toEqual(["/panel"]);
  await mainProcess.checkpointAsync("web-view-sign-in-redirect");
});

test("two views ask at once, and the fields of one stay while the other's question ends", async ({ local, logins, signIns, mainProcess }) => {
  await local.openForPersonInBothAsync(logins.shown("/panel"), logins.onOtherHost("/panel"));
  const [first, second] = [logins.shown("/"), logins.onOtherHost("/")].map(t => signIns.questions.and(mainProcess.window.locator(`[data-host="${new URL(t).host}"]`)));
  if (first === undefined || second === undefined)
    throw new Error("Expected two questions.");
  await expect(first).toBeVisible();
  await second.getByLabel("Name").fill(WebViewLoginsFixture.NAME);
  await second.getByLabel("Password").fill(WebViewLoginsFixture.PASSWORD);
  const kept = await second.getByLabel("Name").elementHandle();

  await first.getByRole("button", { name: "Cancel" }).click();
  await expect(first).toHaveCount(0);

  await expect(local.view).toHaveText("Locked");
  expect([await second.getByLabel("Name").inputValue(), await second.getByLabel("Password").inputValue()]).toEqual([WebViewLoginsFixture.NAME, WebViewLoginsFixture.PASSWORD]);
  expect(await kept?.evaluate(t => t.isConnected)).toBe(true);
  await second.getByRole("button", { name: "Sign in" }).click();
  await expect.poll(() => logins.takeEntered()).toEqual(["/panel"]);
  await mainProcess.checkpointAsync("web-view-sign-in-two");
});

test("a proxy's question names the proxy, not the site", async ({ local, logins, signIns, mainProcess }) => {
  await signIns.useProxyAsync();

  await local.openForPersonAsync(logins.shown("/panel"));
  await signIns.expectAskedAsync(signIns.proxyHost, "proxy open first");
  await signIns.signInAsync();

  await expect(local.view).toHaveText("Through");
  expect(logins.takeEntered()).toEqual([]);
  await mainProcess.checkpointAsync("web-view-sign-in-proxy");
});

test.describe("in an app with agents", () => {
  test.use({ permissionsModule: "notes" });

  test("no page asks for a name and password", async ({ local, logins, signIns, mainProcess }) => {
    const address = logins.shown("/panel").replace("device.example", "127.0.0.1");
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", [new URL(address).origin]);

    await local.openForPersonAsync(address);

    await expect(local.view).toHaveText("Locked");
    await expect(signIns.questions).toHaveCount(0);
    expect(countAsked(await logins.readToldAsync())).toBe(0);
    await mainProcess.checkpointAsync("web-view-sign-in-agents");
  });
});
