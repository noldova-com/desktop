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

const test = base.extend<{ local: WebViewLocalFixture; sitePort: number }>({
  sitePort: async ({}, use) => use(await WebViewLocalFixture.findPortAsync()),
  mainProcessArguments: async ({ sitePort }, use) => {
    await BuildVariantFixture.changeProductAsync(t => JSON.stringify({ ...JSON.parse(t), browserModule: "pages" }));
    await use(WebViewLocalFixture.formatPublicSiteArguments(sitePort));
  },
  local: async ({ mainProcess, sitePort }, use) => {
    await using local = await WebViewLocalFixture.openAsync(mainProcess, false, false, sitePort);
    await use(local);
  }
});

function formatSocket(origin: string): string {
  return `${origin.replace("http:", "ws:")}/socket`;
}

function formatRequests(origin: string): string {
  return `Promise.all([
    fetch("${origin}/fetch", { mode: "no-cors" }).then(() => "answered", () => "refused"),
    new Promise(resolve => { const image = new Image(); image.onload = () => resolve("shown"); image.onerror = () => resolve("refused"); image.src = "${origin}/picture.svg"; }),
    new Promise(resolve => { const socket = new WebSocket("${formatSocket(origin)}"); socket.onclose = () => resolve("closed"); }),
    new Promise(resolve => { const frame = document.createElement("iframe"); frame.allow = "local-network *; loopback-network *; local-network-access *";
      frame.onload = () => resolve("ended"); frame.src = "${origin}/frame"; document.body.append(frame); }),
    fetch("/to?" + encodeURIComponent("${origin}/from-redirect"), { mode: "no-cors" }).then(() => "answered", () => "refused")
  ])`;
}

test.describe("an app without agents", () => {
  test("opens a device of the person's network by any name and however the person gets there", async ({ local, mainProcess }) => {
    for (const origin of [local.publicNameOrigin, local.namedOrigin, local.routerOrigin]) {
      const showSiteAsync = async (): Promise<void> => {
        expect(await local.openForPersonAsync(`${local.publicSiteOrigin}/`)).toMatchObject({ kind: "Started" });
        await expect(local.view).toHaveText("Site");
      };
      const expectShownAsync = async (path: string): Promise<void> => {
        await expect(local.view).toHaveAttribute("data-address", `${origin}${path}`);
        await expect(local.view).toHaveText("Signed in");
      };
      expect(await local.openForPersonAsync(`${origin}/typed`)).toMatchObject({ kind: "Started" });
      await expectShownAsync("/typed");
      local.takeAsked();
      expect(await local.actForPersonAsync("Reload")).toMatchObject({ kind: "Started" });
      await expect.poll(() => local.readAsked()).toContain("/typed");
      await showSiteAsync();
      expect(await local.actForPersonAsync("Back")).toMatchObject({ kind: "Started" });
      await expectShownAsync("/typed");
      expect(await local.openFromLaunchAsync(`${origin}/program`)).toMatchObject({ kind: "Started" });
      await expectShownAsync("/program");
      for (const [script, path] of [
        [`location.href = "${origin}/script"`, "/script"], [`location.href = "/to?" + encodeURIComponent("${origin}/redirect")`, "/redirect"],
        [`const link = document.createElement("a"); link.href = "${origin}/link"; document.body.append(link); link.click()`, "/link"]
      ] as const) {
        await showSiteAsync();
        await local.runAsync(`void setTimeout(() => { ${script}; })`);
        await expectShownAsync(path);
      }
      await showSiteAsync();
      await local.askForNewTabAsync(`window.open("${origin}/new-tab")`);
      await expect(local.newTab).toHaveAttribute("data-address", `${origin}/new-tab`);
      await expect(local.newTab).toHaveText("Signed in");
      await local.openPopUpAsync(`${origin}/pop-up`);
      await expect.poll(() => local.readPopUpAsync()).toBe(`${origin}/pop-up Signed in`);
      await local.closePopUpAsync();
      mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/);
    }
    await mainProcess.checkpointAsync("web-view-network");
  });

  test("opens a device again in a tab the next start brings back", async ({ local, mainProcess }) => {
    await mainProcess.reopenAsync();
    await expect(local.view).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", { publicOrigins: [] });

    expect(await local.openFromLaunchAsync(`${local.publicNameOrigin}/kept`, true)).toMatchObject({ kind: "Started" });

    await expect(local.view).toHaveText("Signed in");
    expect(local.readAsked()).toContain("/kept");
  });

  test("lets a site's page reach a device with a fetch, a picture, a WebSocket and a frame, without a question", async ({ local }) => {
    await local.openForPersonAsync(`${local.publicSiteOrigin}/`);
    await expect(local.view).toHaveText("Site");
    for (const origin of [local.routerOrigin, local.publicNameOrigin]) {
      expect(await local.runAsync(formatRequests(origin)), origin).toEqual(["answered", "shown", "closed", "ended", "answered"]);
      expect(local.takeAsked(), origin).toEqual(["/fetch", "/frame", "/from-redirect", "/picture.svg", "/socket"]);
    }
    expect(await local.runAsync("Promise.all([\"local-network\", \"loopback-network\"].map(name => navigator.permissions.query({ name }).then(t => t.state, () => \"unknown\")))"))
      .not.toContain("denied");
  });

  test("keeps the app's own ports closed under every name, and says that the app uses the port", async ({ local, mainProcess }) => {
    const { port } = new URL(String(await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.openEndpoint", null)));
    await local.openForPersonAsync(`${local.publicSiteOrigin}/`);
    await expect(local.view).toHaveText("Site");
    await local.watchSentAsync();
    for (const host of ["127.0.0.1", "localhost", "a.localhost", "[::1]", "0.0.0.0", "nas", "device.example"]) {
      const origin = `http://${host}:${port}`;
      expect(await local.openForPersonAsync(`${origin}/`), host).toEqual({ kind: "Refused", origin, isAppPort: true });
      expect(await local.runAsync(formatRequests(origin)), host).toEqual(["refused", "refused", "closed", "ended", "refused"]);
      for (const script of [`location.href = "${origin}/"`, `location.href = "/to?" + encodeURIComponent("${origin}/")`])
        expect(await local.refuseAsync(script), host).toMatchObject({ isAppPort: true });
      await expect.poll(() => local.readAddressAsync(), host).toBe(`${local.publicSiteOrigin}/`);
    }

    expect(await local.runAsync(formatRequests(local.routerOrigin))).toEqual(["answered", "shown", "closed", "ended", "answered"]);
    const sent = await local.readSentAsync();
    expect(sent).toEqual(expect.arrayContaining([`${local.routerOrigin}/fetch`, `${local.routerOrigin}/picture.svg`, `${local.routerOrigin.replace("http:", "ws:")}/socket`]));
    expect(sent.filter(t => new URL(t).port === port)).toEqual([]);
  });

  test("says only that a name isn't found when there is no such name", async ({ local, mainProcess }) => {
    const view = await local.view.getAttribute("data-view");

    expect(await local.openForPersonAsync("http://missing.example/")).toMatchObject({ kind: "Started" });

    await expect.poll(() => PageBridgeFixture.payloadAsync(mainProcess.window, "pages.events", null)).toContain(`${view} LoadFailed`);
    expect(await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.refusals", null)).toEqual([]);
    await expect.poll(() => mainProcess.failures.filter(t => t.includes("ERR_NAME_NOT_RESOLVED")).length).toBeGreaterThan(0);
    mainProcess.acceptFailures(/Failed to load URL: http:\/\/missing\.example\/ with error: ERR_NAME_NOT_RESOLVED|--trace-warnings/);
  });

  test("keeps a view with its own list of sites to it beside an open tab", async ({ local, mainProcess }) => {
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", { publicOrigins: [], view: 1 });
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", [local.publicSiteOrigin]);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", { publicOrigins: [], view: 1 });
    await local.openForPersonAsync(`${local.publicSiteOrigin}/`);
    await expect(local.view).toHaveText("Site");
    expect(await local.leadNewTabAsync(`${local.publicNameOrigin}/beside`)).toMatchObject({ kind: "Started" });
    await expect(local.newTab).toHaveText("Signed in");
    local.takeAsked();
    const worker = `new Promise(resolve => {
      const code = "const socket = new WebSocket(${JSON.stringify(formatSocket(local.publicNameOrigin)).replaceAll("\"", "'")}); socket.onclose = () => postMessage('closed');";
      new Worker(URL.createObjectURL(new Blob([code]))).onmessage = t => resolve(t.data);
    })`;

    expect(await local.openForPersonAsync(`${local.publicNameOrigin}/typed`)).toMatchObject({ kind: "Refused" });
    await local.refuseAsync(`location.href = "${local.publicNameOrigin}/link"`);
    expect(await local.runAsync(worker)).toBe("closed");
    expect(local.takeAsked().filter(t => t !== "/favicon.ico")).toEqual([]);

    await local.runInNewTabAsync(worker);
    expect(local.takeAsked().filter(t => t !== "/favicon.ico")).toEqual(["/socket"]);
  });
});
