/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rename } from "node:fs/promises";
import { join } from "node:path";

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import { expect, test as base } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { WebViewLocalFixture } from "./fixtures/web-view-local.fixture.ts";

const test = base.extend<{ local: WebViewLocalFixture; browserModule: string | null }>({
  browserModule: ["pages", { option: true }],
  mainProcessArguments: async ({ browserModule }, use) => {
    if (browserModule !== null)
      await BuildVariantFixture.changeProductAsync(t => JSON.stringify({ ...JSON.parse(t), browserModule }));
    await use([]);
  },
  local: async ({ mainProcess }, use) => {
    await using local = await WebViewLocalFixture.openAsync(mainProcess);
    await use(local);
  }
});

const saved = test.extend<{ savedUrl: string }>({
  local: async ({ mainProcess }, use) => {
    await using local = await WebViewLocalFixture.openAsync(mainProcess, true);
    await use(local);
  },
  savedUrl: "file:///My%20page.html"
});

saved("a file handed to the browser opens with its saved pictures and styles only", async ({ local, savedUrl: url, mainProcess }) => {
  const other = await mainProcess.window.locator("[data-fixture-content=pages-view-1]").getAttribute("data-view");
  expect(await PageBridgeFixture.evaluateAsync(mainProcess.window, (bridge, [id, address]) =>
    bridge.navigateWebView("pages", id, address, false, false, true, true), [String(other), url] as const)).toMatchObject({ kind: "Refused" });
  expect(await local.openForPersonAsync(local.siteOrigin)).toEqual({ kind: "Started" });
  await expect(local.view).toHaveText("Site");
  expect(await local.openFromLaunchAsync(url)).toEqual({ kind: "Started" });
  await expect(local.view).toHaveText("Saved");
  await expect(local.view).toHaveAttribute("data-address", url);
  await expect.poll(() => local.runAsync("[self.origin, isSecureContext, document.images[0]?.naturalWidth, getComputedStyle(document.body).color]"))
    .toEqual(["null", false, 23, "rgb(10, 20, 30)"]);
  const refused = await PageBridgeFixture.answerAsync(mainProcess.window, "pages.control", { view: 0, isControlled: true });
  expect(refused.hasField("payload")).toBe(false);
  expect(await local.runAsync("Notification.requestPermission()")).toBe("denied");
  const addresses = new Set([await local.readAddressAsync()]);
  const length = (await local.readHistoryAsync()).length;
  for (const action of ["Reload", "Forward", "Back"] as const) {
    if (action === "Forward") {
      expect(await local.actForPersonAsync("Back")).toEqual({ kind: "Started" });
      await expect(local.view).toHaveText("Site");
    }
    if (action === "Back") {
      expect(await local.openForPersonAsync(local.siteOrigin)).toEqual({ kind: "Started" });
      await expect(local.view).toHaveText("Site");
    }
    expect(await local.actForPersonAsync(action)).toEqual({ kind: "Started" });
    await expect.poll(async () => {
      const current = await local.readAddressAsync();
      return current?.startsWith("local-page://") && !addresses.has(current);
    }, `Fresh saved page after ${action}`).toBe(true);
    addresses.add(await local.readAddressAsync());
    await expect(local.view).toHaveAttribute("data-address", url);
    expect(await local.runAsync("document.images[0]?.naturalWidth")).toBe(23);
    expect(await local.readHistoryAsync()).toHaveLength(action === "Back" ? length + 1 : length);
  }
});

saved("a missing file handed to the browser reports a failed load at its original address", async ({ local, savedUrl, mainProcess }) => {
  await rename(join(mainProcess.dataDirectory, "My page.html"), join(mainProcess.dataDirectory, "moved.html"));
  const view = await local.view.getAttribute("data-view");
  expect(await local.openFromLaunchAsync(savedUrl)).toEqual({ kind: "Started" });
  await expect(local.view).toHaveAttribute("data-address", savedUrl);
  await expect.poll(() => PageBridgeFixture.payloadAsync(mainProcess.window, "pages.events", null)).toContain(`${view} LoadFailed`);
});

saved("a site immediately following a file handed to the browser cannot use its pictures", async ({ local, savedUrl }) => {
  for (let round = 0; round < 20; round++) {
    expect(await local.openFromLaunchAsync(savedUrl)).toEqual({ kind: "Started" });
    await expect(local.view).toHaveText("Saved");
    await expect.poll(() => local.runAsync("document.images[0]?.naturalWidth")).toBe(23);
    const picture = await local.runAsync("document.images[0].src");
    await local.runAsync(`void location.assign("${local.siteOrigin}/saved-picture#${encodeURIComponent(String(picture))}")`);
    await expect(local.view).toHaveText("Blocked");
  }
});

for (const action of ["a page reload", "a pop-up taking its opener to about:blank"]) {
  saved(`a file handed to the browser ends access on ${action}`, async ({ local, savedUrl, mainProcess }) => {
    saved.setTimeout(180_000);
    const rounds = 20;
    for (let round = 0; round < rounds; round++) {
      const previous = await local.readAddressAsync();
      expect(await local.openFromLaunchAsync(savedUrl)).toEqual({ kind: "Started" });
      await expect.poll(async () => {
        const current = await local.readAddressAsync();
        return current !== previous && current?.startsWith("local-page://");
      }).toBe(true);
      await expect.poll(() => local.runAsync("document.images[0]?.naturalWidth")).toBe(23);
      const picture = await local.runAsync("document.images[0].src");
      if (action === "a page reload")
        await local.leaveFromPageAsync(null);
      else
        await local.leaveThroughPopUpAsync();
      expect(await local.readPictureAsync(String(picture) + "?later"), `After ${action}, round ${round}`).toBe("blocked");
    }
    if (action !== "a page reload")
      expect(mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/)).toHaveLength(rounds);
  });
}

saved("a file handed to the browser cannot follow a linked folder or open special files", async ({ local, savedUrl }) => {
  await local.prepareSpecialFilesAsync();
  expect(await local.openFromLaunchAsync(savedUrl)).toEqual({ kind: "Started" });
  await expect(local.view).toHaveText("Saved");
  await expect.poll(() => local.runAsync("document.readyState")).toBe("complete");
  expect(await local.runAsync("document.images[0].naturalWidth")).toBe(23);
  const names = process.platform === "win32" ? ["picture.svg:stream.svg", "NUL.svg", "CON.svg"] : ["pipe.svg", "link.svg"];
  for (const name of names)
    expect(await local.readPictureAsync("My page_files/" + name), name).toBe("blocked");
  if (process.platform === "win32") {
    for (const url of ["file://host.invalid/share/a.html", "file:///C:/con.html", "file:///C:/a.txt:page.html"])
      expect(await local.openFromLaunchAsync(url)).toMatchObject({ kind: "Refused" });
  }
  await local.linkSavedFolderAsync();
  expect(await local.readPictureAsync("My page_files/picture.svg?after")).toBe("blocked");
});

for (const path of ["/unchanged", "/attachment"]) {
  saved(`a file handed to the browser stays visible after ${path} without further folder access`, async ({ local, savedUrl }) => {
    expect(await local.openFromLaunchAsync(savedUrl)).toEqual({ kind: "Started" });
    await expect(local.view).toHaveText("Saved");
    await expect.poll(() => local.runAsync("document.readyState")).toBe("complete");
    const address = await local.readAddressAsync();
    await local.leaveFromPageAsync(local.siteOrigin + path);
    expect(local.readAsked()).toContain(path);
    expect(await local.readAddressAsync()).toBe(address);
    await expect(local.view).toHaveText("Saved");
    expect(await local.readPictureAsync("My page_files/picture.svg?later")).toBe("blocked");
  });
}

const parts = ["/data.txt", "/frame", "/from-worker.txt", "/home", "/icon.svg", "/picture.svg", "/script.js", "/socket", "/style.css", "/worker.js"];

test.describe("a local address in a browser app", () => {
  test("opens with all its parts each time the person opens it, and moves within itself", async ({ local, mainProcess }) => {
    for (let round = 0; round < 10; round++) {
      expect(await local.openForPersonAsync(`${local.routerOrigin}/`)).toEqual({ kind: "Started" });
      await expect(local.view).toHaveText("Router");
      await expect.poll(() => parts.filter(t => !local.readAsked().includes(t)), `The parts missing in round ${round}.`).toEqual([]);
      local.takeAsked();
      expect(await local.openForPersonAsync(`${local.siteOrigin}/`)).toEqual({ kind: "Started" });
      await expect(local.view).toHaveText("Site");
    }
    await local.openForPersonAsync(`${local.routerOrigin}/home`);
    await expect(local.view).toHaveText("Router");
    await mainProcess.checkpointAsync("web-view-local");
    await local.runAsync("void (location.href = \"/next\")");
    await expect(local.view).toHaveText("Next");
    local.takeAsked();
    await local.runAsync("location.reload()");
    await expect.poll(() => local.readAsked()).toContain("/next");
    await expect.poll(() => local.runAsync("document.title")).toBe("Next");
  });

  test("gets nothing from the page that is being left for it", async ({ local }) => {
    const asked: string[] = [];
    for (let round = 0; round < 5; round++) {
      await local.openForPersonAsync(`${local.siteOrigin}/leave`);
      await expect(local.view).toHaveText("Site");
      await local.openForPersonAsync(`${local.routerOrigin}/home`);
      await expect(local.view).toHaveText("Router");
      await expect.poll(() => parts.filter(t => !local.readAsked().includes(t)), `The parts missing in round ${round}.`).toEqual([]);
      await expect.poll(() => local.runAsync("document.readyState"), `The page of round ${round} has loaded with its frame.`).toBe("complete");
      asked.push(...local.takeAsked());
    }

    expect([...asked, ...local.takeAsked()].filter(t => t.startsWith("/leave"))).toEqual([]);
  });

  test("stays out of reach of another site's page, which the person's Back still leaves for it", async ({ local }) => {
    await local.openForPersonAsync(`${local.routerOrigin}/next`);
    await expect(local.view).toHaveText("Next");
    await local.openForPersonAsync(`${local.siteOrigin}/`);
    await expect(local.view).toHaveText("Site");
    local.takeAsked();
    const router = local.routerOrigin;

    const tried = await local.runAsync(`Promise.all([
      fetch("${router}/fetch", { mode: "no-cors" }).then(() => "answered", () => "refused"),
      new Promise(resolve => { const image = new Image(); image.onload = () => resolve("shown"); image.onerror = () => resolve("refused"); image.src = "${router}/picture.svg"; }),
      new Promise(resolve => { const socket = new WebSocket("${router.replace("http:", "ws:")}/socket"); socket.onclose = () => resolve("closed"); }),
      new Promise(resolve => { const frame = document.createElement("iframe"); frame.onload = () => resolve("ended"); frame.src = "${router}/frame"; document.body.append(frame); }),
      fetch("/to-router", { mode: "no-cors" }).then(() => "answered", () => "refused")
    ])`);
    for (const script of [`location.href = "${router}/link"`, "location.href = \"/to-router\"", "history.back()",
      `const form = document.createElement("form"); form.method = "post"; form.action = "${router}/form"; document.body.append(form); form.submit()`]) {
      await local.runAsync(`void (() => { ${script}; })()`);
      await expect.poll(() => local.runAsync("document.readyState")).toBe("complete");
    }
    await local.openForPersonAsync(`${local.siteOrigin}/to-router`);
    await local.openForPersonAsync(`${local.siteOrigin}/last`);
    await expect(local.view).toHaveAttribute("data-address", `${local.siteOrigin}/last`);

    expect(tried).toEqual(["refused", "refused", "closed", "ended", "refused"]);
    expect(local.takeAsked()).toEqual([]);
    await local.openForPersonAsync(`${router}/next`);
    await expect(local.view).toHaveText("Next");
    await local.openForPersonAsync(`${local.siteOrigin}/`);
    await expect(local.view).toHaveText("Site");
    expect(await local.actForPersonAsync("Back")).toEqual({ kind: "Started" });
    await expect(local.view).toHaveText("Next");
  });

  test("leaves no address a site's redirect chose in the history, so the person's Reload and Back stay with the site", async ({ local }) => {
    const page = `${local.siteOrigin}/`;
    const last = `${local.siteOrigin}/last`;
    for (const isLink of [false, true]) {
      await local.openForPersonAsync(page);
      await expect.poll(() => local.readAddressAsync()).toBe(page);
      const redirects = local.redirects;
      if (isLink)
        await local.runAsync("void (location.href = \"/to-router\")");
      else
        await local.openForPersonAsync(`${local.siteOrigin}/to-router`);
      await expect.poll(() => local.redirects).toBe(redirects + 1);
      await expect.poll(() => local.readAddressAsync()).toBe(page);

      expect(await local.actForPersonAsync("Reload")).toEqual({ kind: "Started" });
      await expect.poll(() => local.readAddressAsync()).toBe(page);
      await local.openForPersonAsync(last);
      await expect.poll(() => local.readAddressAsync()).toBe(last);
      expect(await local.actForPersonAsync("Back")).toEqual({ kind: "Started" });
      await expect.poll(() => local.readAddressAsync()).toBe(page);
      expect((await local.readHistoryAsync()).filter(t => t.startsWith(local.routerOrigin))).toEqual([]);
    }
    expect(local.takeAsked()).toEqual([]);
  });
});

test.describe("a name of the local network in a browser app", () => {
  const named = test.extend<{ named: WebViewLocalFixture }>({
    mainProcessArguments: async ({ browserModule }, use) => {
      await BuildVariantFixture.changeProductAsync(t => JSON.stringify({ ...JSON.parse(t), browserModule }));
      await use([...WebViewLocalFixture.NAMED_ARGUMENTS]);
    },
    named: async ({ mainProcess }, use) => {
      await using local = await WebViewLocalFixture.openNamedAsync(mainProcess);
      await use(local);
    }
  });

  named("opens with its parts for the person, and stays with the address it was opened at", async ({ named: local }) => {
    const ownParts = parts.filter(t => t !== "/icon.svg");
    const fetchAsync = (path: string): Promise<unknown> => local.runAsync(`fetch("${path}").then(t => t.status, () => "refused")`);

    expect(await local.openForPersonAsync(`${local.namedOrigin}/`)).toEqual({ kind: "Started" });
    await expect(local.view).toHaveText("Router");
    await expect.poll(() => ownParts.filter(t => !local.readAsked().includes(t)), "The parts missing.").toEqual([]);
    expect(await fetchAsync("/first.txt")).toBe(200);
    expect(local.takeAsked()).not.toContain("/icon.svg");

    await local.moveNameAsync("192.168.1.30");
    expect(await fetchAsync("/moved.txt")).toBe("refused");
    expect(local.takeAsked()).not.toContain("/moved.txt");
    expect(await local.openForPersonAsync(`${local.namedOrigin}/next`)).toEqual({ kind: "Started" });
    await expect(local.view).toHaveText("Next");
    expect(await fetchAsync("/moved.txt")).toBe(200);

    await local.moveNameAsync("203.0.113.7");
    expect(await local.openForPersonAsync(`${local.namedOrigin}/home`)).toEqual({ kind: "Refused", origin: local.namedOrigin, isUnreachable: true });
    await expect(local.view).toHaveText("Next");
  });

  named("is refused without a lookup to a page of another site", async ({ named: local }) => {
    await local.openForPersonAsync(`${local.siteOrigin}/`);
    await expect(local.view).toHaveText("Site");
    await local.takeLookupsAsync();

    const tried = await local.runAsync(`Promise.all([
      fetch("${local.namedOrigin}/fetch", { mode: "no-cors" }).then(() => "answered", () => "refused"),
      new Promise(resolve => { const socket = new WebSocket("${local.namedOrigin.replace("http:", "ws:")}/socket"); socket.onclose = () => resolve("closed"); }),
      new Promise(resolve => { const frame = document.createElement("iframe"); frame.onload = () => resolve("ended"); frame.src = "${local.namedOrigin}/frame"; document.body.append(frame); })
    ])`);
    await local.runAsync(`void (location.href = "${local.namedOrigin}/link")`);
    await expect.poll(() => local.runAsync("document.readyState")).toBe("complete");

    expect(tried).toEqual(["refused", "closed", "ended"]);
    expect(await local.takeLookupsAsync()).toBe(0);
    expect(local.takeAsked()).toEqual([]);
  });
});

test.describe("a local address in another app", () => {
  test.use({ browserModule: null });

  test("is refused, whoever asks", async ({ local }) => {
    const answer = await local.openForPersonAsync(`${local.routerOrigin}/`);

    expect(answer).toEqual({ kind: "Refused", origin: local.routerOrigin });
    expect(local.takeAsked()).toEqual([]);
  });
});
