/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, rename, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { isAbsolute, join, relative, sep } from "node:path";

import { JsonReader } from "@noldova/context.json";

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { expect, test as base } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { ViewPressFixture } from "./fixtures/view-press.fixture.ts";
import { WebViewCacheFixture } from "./fixtures/web-view-cache.fixture.ts";
import { WebViewLocalFixture } from "./fixtures/web-view-local.fixture.ts";
import { WebViewSessionsFixture } from "./fixtures/web-view-sessions.fixture.ts";

const test = base.extend<{ local: WebViewLocalFixture; browserModule: string | null; permissionsModule: string | null; hostRules: readonly string[] }>({
  browserModule: ["pages", { option: true }],
  permissionsModule: [null, { option: true }],
  hostRules: [[], { option: true }],
  mainProcessArguments: async ({ browserModule, permissionsModule, hostRules }, use) => {
    await BuildVariantFixture.changeProductAsync(t => JSON.stringify({ ...JSON.parse(t), ...browserModule === null ? {} : { browserModule }, ...permissionsModule === null ? {} : { permissionsModule } }));
    await use(hostRules);
  },
  local: async ({ mainProcess }, use) => {
    await using local = await WebViewLocalFixture.openAsync(mainProcess);
    await use(local);
  }
});

async function checkSectionHistoryAsync(local: WebViewLocalFixture, title: string): Promise<void> {
  for (const action of ["Back", "Forward"] as const) {
    expect(await local.actForPersonAsync(action)).toMatchObject({ kind: "Started" });
    const target = action === "Back" ? "file:///Resume.html" : "file:///Resume.html#section";
    await expect(local.view).toHaveAttribute("data-address", target);
    await expect.poll(() => local.readAddressAsync()).toMatch(/^local-page:\/\//u);
    expect(await local.runAsync("document.title")).toBe(title);
    expect(await local.runAsync(`new Promise(resolve => {
      const image = new Image();
      image.onload = image.onerror = () => resolve(image.naturalWidth);
      image.src = "Resume_files/map.svg?${action}";
    })`), action).toBe(23);
  }
}

async function saveMapAsync(directory: string): Promise<void> {
  const folder = join(directory, "Resume_files");
  await mkdir(folder);
  await writeFile(join(folder, "map.svg"), '<svg xmlns="http://www.w3.org/2000/svg" width="23" height="10"></svg>');
}

test("a file handed to the browser returns to a section after the renderer crashes", async ({ mainProcess }) => {
  if (process.platform === "linux")
    await mainProcess.prepareStartsAsync(WebViewSessionsFixture.protectAsync);
  await using local = await WebViewLocalFixture.openAsync(mainProcess, false, true);
  await saveMapAsync(mainProcess.dataDirectory);
  expect(await local.openFromLaunchAsync("file:///Resume.html")).toMatchObject({ kind: "Started" });
  await expect(local.view).toHaveText("Original");
  await local.runAsync("location.hash = 'section'");
  await expect(local.view).toHaveAttribute("data-address", "file:///Resume.html#section");
  await mainProcess.application.evaluate(({ webContents }) => {
    const page = webContents.getAllWebContents().find(t => t.getURL().startsWith("local-page://"));
    if (page === undefined)
      throw new Error("Expected the saved page.");
    page.forcefullyCrashRenderer();
  });
  await expect(local.view).toHaveAttribute("data-event", "Crashed");
  await checkSectionHistoryAsync(local, "Original");
});

test("a file handed to the browser reopens in its tab after an editor replaces it and the app restarts", async ({ mainProcess }) => {
  if (process.platform === "linux")
    await mainProcess.prepareStartsAsync(WebViewSessionsFixture.protectAsync);
  await using local = await WebViewLocalFixture.openAsync(mainProcess, false, true);
  await saveMapAsync(mainProcess.dataDirectory);
  const address = "file:///Resume.html";
  expect(await local.openFromLaunchAsync(address)).toMatchObject({ kind: "Started" });
  await expect(local.view).toHaveText("Original");
  await local.runAsync("location.hash = 'section'");
  await expect(local.view).toHaveAttribute("data-address", address + "#section");
  const original = await local.readAddressAsync();
  const file = join(mainProcess.dataDirectory, "Resume.html");
  await rename(file, join(mainProcess.dataDirectory, "original.html"));
  await writeFile(file, "<title>Edited</title><script>document.title = 'Wrong'</script>");
  expect(await local.actForPersonAsync("Reload")).toMatchObject({ kind: "Started" });
  await expect(local.view).toHaveText("Edited");
  const edited = await local.readAddressAsync();
  expect(edited).not.toBe(original);
  const path = relative(homedir(), file);
  const canReplace = process.platform !== "win32" || !isAbsolute(path) && !path.startsWith(".." + sep);
  await mainProcess.restartAsync(async () => {
    if (!canReplace)
      return;
    await rename(file, join(mainProcess.dataDirectory, "edited.html"));
    await writeFile(file, "<title>Restored</title><script>document.title = 'Wrong'</script>");
  });
  await expect(local.view).toHaveAttribute("data-view", /./);
  await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", { publicOrigins: [local.siteOrigin] });
  const refused = await PageBridgeFixture.answerAsync(mainProcess.window, "pages.control", { view: 0, isControlled: true });
  expect(refused.hasField("payload")).toBe(false);
  expect(await local.openFromLaunchAsync(address, true)).toMatchObject({ kind: "Started" });
  await expect(local.view).toHaveText(canReplace ? "Restored" : "Edited");
  const addresses: (string | null)[] = [original, edited];
  await expect.poll(async () => {
    const restored = await local.readAddressAsync();
    return restored?.startsWith("local-page://") === true && !addresses.includes(restored);
  }, { message: "The file should open at a new local address." }).toBe(true);
  await expect(local.view).toHaveAttribute("data-address", address + "#section");
  await checkSectionHistoryAsync(local, canReplace ? "Restored" : "Edited");
});

test("a file handed to the browser checks the file again when the tab wakes", async ({ mainProcess }) => {
  if (process.platform === "linux")
    await mainProcess.prepareStartsAsync(WebViewSessionsFixture.protectAsync);
  await using local = await WebViewLocalFixture.openAsync(mainProcess, false, true);
  await saveMapAsync(mainProcess.dataDirectory);
  const address = "file:///Resume.html";
  expect(await local.openFromLaunchAsync(address)).toMatchObject({ kind: "Started" });
  await expect(local.view).toHaveText("Original");
  await local.runAsync("location.hash = 'section'");
  await expect(local.view).toHaveAttribute("data-address", address + "#section");
  const previous = await local.readAddressAsync();
  const view = await local.view.getAttribute("data-view");
  expect(await PageBridgeFixture.evaluateAsync(mainProcess.window, (bridge, id) => {
    bridge.setWebViewShown("pages", id, false);
    return bridge.sleepWebView("pages", id, false);
  }, String(view))).toBe("Asleep");
  const file = join(mainProcess.dataDirectory, "Resume.html");
  await rename(file, join(mainProcess.dataDirectory, "old.html"));
  await writeFile(file, "<title>Awake</title>");
  await mainProcess.window.reload();
  await expect(local.view).toHaveAttribute("data-view", /./);
  await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", { publicOrigins: [local.siteOrigin] });
  expect(await local.openFromLaunchAsync(address, true)).toMatchObject({ kind: "Started" });
  await expect(local.view).toHaveText("Awake");
  await expect(local.view).toHaveAttribute("data-address", address + "#section");
  expect(await local.readAddressAsync()).not.toBe(previous);
  await checkSectionHistoryAsync(local, "Awake");
  expect(await local.openFromLaunchAsync(String(previous))).toMatchObject({ kind: "Refused" });
});

test("a file handed to the browser cannot reopen from its display address without protected storage", async ({ mainProcess }) => {
  await mainProcess.prepareStartsAsync(application => application.evaluate(({ safeStorage }) => {
    safeStorage.isAsyncEncryptionAvailable = () => Promise.resolve(false);
  }));
  await using local = await WebViewLocalFixture.openAsync(mainProcess, false, true);
  const address = "file:///Resume.html";
  expect(await local.openFromLaunchAsync(address)).toMatchObject({ kind: "Started" });
  await expect(local.view).toHaveText("Original");
  const previous = await local.readAddressAsync();
  await mainProcess.reopenAsync();
  await expect(local.view).toHaveAttribute("data-view", /./);
  await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", { publicOrigins: [local.siteOrigin] });
  expect(await local.openFromLaunchAsync(address, true)).toMatchObject({ kind: "Refused" });
  expect(await local.openFromLaunchAsync(String(previous))).toMatchObject({ kind: "Refused" });
  await expect(local.view).not.toHaveText("Original");
  expect(mainProcess.acceptFailures(/This system protects no secrets, so no web view's session is kept for the next start\./u)).toHaveLength(2);
});

for (const clear of ["one entry", "the history", "the profile"]) {
  test(`a file handed to the browser loses access when the person clears ${clear}`, async ({ mainProcess }) => {
    if (process.platform === "linux")
      await mainProcess.prepareStartsAsync(WebViewSessionsFixture.protectAsync);
    await using local = await WebViewLocalFixture.openAsync(mainProcess, false, true);
    const address = "file:///Resume.html";
    expect(await local.openFromLaunchAsync(address)).toMatchObject({ kind: "Started" });
    await expect(local.view).toHaveText("Original");
    const sessions = () => WebViewSessionsFixture.listAsync(mainProcess);
    await expect.poll(sessions).toHaveLength(1);
    if (clear === "the profile")
      await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.clear", "main");
    else
      await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.forget", clear === "one entry" ? { addresses: [address] } : null);
    await expect.poll(sessions).toHaveLength(0);
    const controlled = await PageBridgeFixture.answerAsync(mainProcess.window, "pages.control", { view: 0, isControlled: true });
    expect(controlled.hasField("payload")).toBe(false);
    await mainProcess.reopenAsync();
    await expect(local.view).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", { publicOrigins: [local.siteOrigin] });
    expect(await local.openFromLaunchAsync(address, true)).toMatchObject({ kind: "Refused" });
    await expect(local.view).not.toHaveText("Original");
  });
}

test("a file handed to the browser cannot be claimed twice or restored with a closed instance", async ({ mainProcess }) => {
  if (process.platform === "linux")
    await mainProcess.prepareStartsAsync(WebViewSessionsFixture.protectAsync);
  await using local = await WebViewLocalFixture.openAsync(mainProcess, false, true);
  const { window } = mainProcess;
  const address = "file:///Resume.html";
  expect(await local.openFromLaunchAsync(address)).toMatchObject({ kind: "Started" });
  await expect(local.view).toHaveText("Original");
  const marker = await window.locator("h1[data-fixture-content^=pages-page-]").getAttribute("data-fixture-content");
  const instance = marker?.slice("pages-page-".length);
  expect(instance).toBeTruthy();
  expect(await PageBridgeFixture.evaluateAsync(window, (bridge, key) =>
    bridge.openWebView("pages", { name: "pages.page", instance: key }, "main", null, undefined,
      { sessionKey: "page-0", keepsFormText: false, historyOf: null, startsFresh: false, keepsClosedHistory: true }), instance)).toBeNull();
  await window.getByRole("tab", { name: address, exact: true }).click({ button: "middle" });
  await expect(local.view).toHaveCount(0);
  await CommandSearchFixture.searchAsync(window, "Repeat the file instance");
  await window.keyboard.press("Enter");
  await expect(local.view).toHaveAttribute("data-view", /./);
  await PageBridgeFixture.payloadAsync(window, "pages.allow", { publicOrigins: [local.siteOrigin] });
  expect(await local.openFromLaunchAsync(address, true)).toMatchObject({ kind: "Refused" });
  await expect(local.view).not.toHaveText("Original");
});

for (const { closed, first } of [{ closed: false, first: false }, { closed: true, first: false }, { closed: false, first: true }, { closed: true, first: true }]) {
  test(`a file handed to the browser stays closed ${first ? "in front of" : "behind"} a site in ${closed ? "Recently closed" : "a copy"}`, async ({ mainProcess }) => {
    if (process.platform === "linux")
      await mainProcess.prepareStartsAsync(WebViewSessionsFixture.protectAsync);
    await using local = await WebViewLocalFixture.openAsync(mainProcess, false, true);
    const address = "file:///Resume.html";
    expect(await local.openFromLaunchAsync(address)).toMatchObject({ kind: "Started" });
    await expect(local.view).toHaveText("Original");
    expect(await local.openForPersonAsync(local.siteOrigin)).toMatchObject({ kind: "Started" });
    await expect(local.view).toHaveText("Site");
    if (first) {
      expect(await local.actForPersonAsync("Back")).toMatchObject({ kind: "Started" });
      await expect(local.view).toHaveText("Original");
    }
    const { window } = mainProcess;
    if (closed) {
      await window.getByRole("tab", { name: address, exact: true }).click({ button: "middle" });
      await expect(local.view).toHaveCount(0);
    }
    await CommandSearchFixture.searchAsync(window, "Copy the keeping page");
    await window.keyboard.press("Enter");
    const page = window.locator("nol-pages-page").filter({ has: window.locator("[data-fixture-content=pages-page-copy]") })
      .locator("[data-fixture-content=pages-view-0]");
    await expect(page).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(window, "pages.allow", { publicOrigins: [local.siteOrigin] });
    const id = String(await page.getAttribute("data-view"));
    await PageBridgeFixture.evaluateAsync(window, (bridge, [view, site]) => bridge.navigateWebView("pages", view, site, true, false, true, true),
      [id, first ? address : local.siteOrigin] as const);
    if (!first) {
      await expect(page).toHaveText("Site");
      expect(await PageBridgeFixture.evaluateAsync(window, (bridge, view) => bridge.actOnWebView("pages", view, "Back"), id)).toMatchObject({ kind: "Started" });
    }
    await expect(page).toHaveAttribute("data-address", address);
    await expect.poll(() => PageBridgeFixture.payloadAsync(window, "pages.events", null)).toContain(`${id} LoadFailed`);
    await expect(page).not.toHaveText("Original");
    expect(await PageBridgeFixture.evaluateAsync(window, (bridge, view) => bridge.actOnWebView("pages", view, "Forward"), id)).toMatchObject({ kind: "Started" });
    await expect(page).toHaveText("Site");
  });
}

const saved = test.extend<{ savedUrl: string }>({
  local: async ({ mainProcess }, use) => {
    await using local = await WebViewLocalFixture.openAsync(mainProcess, "My page.html");
    await use(local);
  },
  savedUrl: "file:///My%20page.html"
});

saved("a file handed to the browser keeps its section and lazy pictures across history moves", async ({ local, savedUrl }) => {
  expect(await local.openFromLaunchAsync(savedUrl)).toMatchObject({ kind: "Started" });
  await expect(local.view).toHaveText("Saved");
  await local.runAsync("const a = document.createElement('a'); a.href = '#section'; document.body.append(a); a.click()");
  await expect(local.view).toHaveAttribute("data-address", savedUrl + "#section");
  for (const [index, action] of (["Back", "Forward", "Reload", "Back", "Forward"] as const).entries()) {
    const previous = await local.readAddressAsync();
    expect(await local.actForPersonAsync(action)).toMatchObject({ kind: "Started" });
    await expect.poll(async () => {
      const current = await local.readAddressAsync();
      return current?.startsWith("local-page://") && current !== previous;
    }, action).toBe(true);
    await expect(local.view).toHaveAttribute("data-address", action === "Back" ? savedUrl : savedUrl + "#section");
    expect(await local.runAsync(`new Promise(resolve => {
      const image = new Image();
      image.onload = image.onerror = () => resolve(image.naturalWidth);
      image.src = "My page_files/picture.svg?section=${index}";
    })`), action).toBe(23);
  }
});

saved("a file handed to the browser opens with its saved pictures and styles only", async ({ local, savedUrl: url, mainProcess }) => {
  const other = await mainProcess.window.locator("[data-fixture-content=pages-view-1]").getAttribute("data-view");
  expect(await PageBridgeFixture.evaluateAsync(mainProcess.window, (bridge, [id, address]) =>
    bridge.navigateWebView("pages", id, address, false, false, true, true), [String(other), url] as const)).toMatchObject({ kind: "Refused" });
  expect(await local.openForPersonAsync(local.siteOrigin)).toMatchObject({ kind: "Started" });
  await expect(local.view).toHaveText("Site");
  expect(await local.openFromLaunchAsync(url)).toMatchObject({ kind: "Started" });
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
      expect(await local.actForPersonAsync("Back")).toMatchObject({ kind: "Started" });
      await expect(local.view).toHaveText("Site");
    }
    if (action === "Back") {
      expect(await local.openForPersonAsync(local.siteOrigin)).toMatchObject({ kind: "Started" });
      await expect(local.view).toHaveText("Site");
    }
    expect(await local.actForPersonAsync(action)).toMatchObject({ kind: "Started" });
    await expect.poll(async () => {
      const current = await local.readAddressAsync();
      return current?.startsWith("local-page://") && !addresses.has(current);
    }, `Fresh saved page after ${action}`).toBe(true);
    addresses.add(await local.readAddressAsync());
    await expect(local.view).toHaveAttribute("data-address", url);
    await expect.poll(() => local.runAsync("document.images[0]?.complete"), `Image loaded after ${action}`).toBe(true);
    expect(await local.runAsync("document.images[0]?.naturalWidth")).toBe(23);
    expect(await local.readHistoryAsync()).toHaveLength(action === "Back" ? length + 1 : length);
  }
});

for (const name of ["My page.html", "טיול.html", "رحلة.html"]) {
  test(`a file handed to the browser without a title shows its file name ${name}`, async ({ mainProcess }) => {
    await using local = await WebViewLocalFixture.openAsync(mainProcess, name);
    await writeFile(join(mainProcess.dataDirectory, name), "<!doctype html><p>Trip</p>");
    const address = `file:///${encodeURIComponent(name)}`;
    expect(await local.openFromLaunchAsync(address)).toMatchObject({ kind: "Started" });
    await expect(local.view).toHaveAttribute("data-address", address);
    await expect.poll(() => local.runAsync("document.body.innerText")).toBe("Trip");
    await expect(local.view).toHaveText(name);
  });
}

saved("a missing file handed to the browser reports a failed load at its original address", async ({ local, savedUrl, mainProcess }) => {
  await rename(join(mainProcess.dataDirectory, "My page.html"), join(mainProcess.dataDirectory, "moved.html"));
  const view = await local.view.getAttribute("data-view");
  expect(await local.openFromLaunchAsync(savedUrl)).toMatchObject({ kind: "Started" });
  await expect(local.view).toHaveAttribute("data-address", savedUrl);
  await expect.poll(() => PageBridgeFixture.payloadAsync(mainProcess.window, "pages.events", null)).toContain(`${view} LoadFailed`);
  await expect(local.view).toHaveText("My page.html");
});

saved("a site immediately following a file handed to the browser cannot use its pictures", async ({ local, savedUrl }) => {
  for (let round = 0; round < 20; round++) {
    expect(await local.openFromLaunchAsync(savedUrl)).toMatchObject({ kind: "Started" });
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
      expect(await local.openFromLaunchAsync(savedUrl)).toMatchObject({ kind: "Started" });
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
  expect(await local.openFromLaunchAsync(savedUrl)).toMatchObject({ kind: "Started" });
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
    expect(await local.openFromLaunchAsync(savedUrl)).toMatchObject({ kind: "Started" });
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
      expect(await local.openForPersonAsync(`${local.routerOrigin}/`)).toMatchObject({ kind: "Started" });
      await expect(local.view).toHaveText("Router");
      await expect.poll(() => parts.filter(t => !local.readAsked().includes(t)), `The parts missing in round ${round}.`).toEqual([]);
      local.takeAsked();
      expect(await local.openForPersonAsync(`${local.siteOrigin}/`)).toMatchObject({ kind: "Started" });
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

  test("opens when another site's page leads its tab there", async ({ local }) => {
    const router = local.routerOrigin;
    await local.openForPersonAsync(`${local.siteOrigin}/`);
    await expect(local.view).toHaveText("Site");

    const ways: readonly (readonly [string, string, string])[] = [
      ["location.href = \"/to-router\"", `${router}/from-redirect`, "/from-redirect"],
      ["location.href = \"/to-localhost\"", `${local.localhostOrigin}/from-redirect`, "/from-redirect"],
      [`location.href = "${router}/script"`, `${router}/script`, "/script"],
      [`location.replace("${local.localhostOrigin}/replaced")`, `${local.localhostOrigin}/replaced`, "/replaced"],
      [`const link = document.createElement("a"); link.href = "${router}/link"; document.body.append(link); link.click()`, `${router}/link`, "/link"],
      [`const form = document.createElement("form"); form.method = "post"; form.action = "${router}/form"; document.body.append(form); form.submit()`, `${router}/form`, "/form by POST"]
    ];
    for (const [script, address, asked] of ways) {
      await local.runAsync(`void setTimeout(() => { ${script}; })`);
      await expect(local.view, script).toHaveAttribute("data-address", address);
      await expect(local.view).toHaveText("Signed in");
      expect(local.takeAsked().filter(t => t !== "/favicon.ico"), script).toEqual([asked]);
      await local.openForPersonAsync(`${local.siteOrigin}/`);
      await expect(local.view).toHaveText("Site");
    }
  });

  test("opens again by Back and Reload once a site has led the tab there, and by the site's own way back", async ({ local }) => {
    const back = `${local.routerOrigin}/from-redirect`;
    const page = `${local.siteOrigin}/`;
    await local.openForPersonAsync(`${local.siteOrigin}/to-router`);
    await expect.poll(() => local.readAddressAsync()).toBe(back);
    local.takeAsked();

    expect(await local.actForPersonAsync("Reload")).toMatchObject({ kind: "Started" });
    await expect.poll(() => local.readAsked()).toContain("/from-redirect");
    await local.openForPersonAsync(page);
    await expect.poll(() => local.readAddressAsync()).toBe(page);
    expect(await local.actForPersonAsync("Back")).toMatchObject({ kind: "Started" });
    await expect.poll(() => local.readAddressAsync()).toBe(back);
    await local.openForPersonAsync(page);
    await expect.poll(() => local.readAddressAsync()).toBe(page);
    await local.runAsync("void setTimeout(() => history.back())");
    await expect.poll(() => local.readAddressAsync()).toBe(back);
  });

  test("opens in a pop-up a site's page opens there, or that a site leads there", async ({ local, mainProcess }) => {
    const ways: readonly (readonly [string, string])[] = [
      [`${local.siteOrigin}/to-router`, local.routerOrigin], [`${local.routerOrigin}/from-redirect`, local.routerOrigin],
      [`${local.siteOrigin}/to-localhost`, local.localhostOrigin], [`${local.localhostOrigin}/from-redirect`, local.localhostOrigin]
    ];
    for (const [url, tool] of ways) {
      await local.openForPersonAsync(`${local.siteOrigin}/`);
      await expect(local.view).toHaveText("Site");
      local.takeAsked();
      await local.openPopUpAsync(url);

      await expect.poll(() => local.readPopUpAsync(), url).toBe(`${tool}/from-redirect Signed in`);
      expect(local.takeAsked().filter(t => t !== "/favicon.ico")).toEqual(["/from-redirect"]);
      await local.closePopUpAsync();
    }
    mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/);
  });
});

test.describe("a new tab in a browser app", () => {
  test("opens a local address a site chose, as other browsers send it, with the form it sent", async ({ local }) => {
    const told = `${local.routerOrigin}/told`;
    const sentForm = `POST cross-site ${local.siteOrigin} no cookies code=a+b%26c`;
    const form = `const form = document.createElement("form"); form.method = "post"; form.target = "_blank"; form.action = "${told}";
      const code = document.createElement("input"); code.name = "code"; code.value = "a b&c"; form.append(code); document.body.append(form); form.submit()`;
    await local.openForPersonAsync(`${local.routerOrigin}/sign`);
    await expect(local.view).toHaveText("Signed");
    await local.openForPersonAsync(told);
    await expect(local.view).toHaveText("Told");
    await local.openForPersonAsync(`${local.siteOrigin}/`);
    await expect(local.view).toHaveText("Site");
    expect(local.takeSenders()).toEqual(["GET none own=1; linked=2"]);
    const ways: readonly (readonly [string, string])[] = [
      [`window.open("${told}")`, "GET cross-site linked=2"], ["window.open(\"/to-told\")", "GET cross-site linked=2"],
      [`window.open("${local.localhostOrigin}/told")`, "GET cross-site no cookies"], [form, sentForm]
    ];

    for (const [script, sender] of ways) {
      await local.askForNewTabAsync(script);
      await expect(local.newTab, script).toHaveText("Told");
      expect(local.takeSenders(), script).toEqual([sender]);
      expect(await local.leadNewTabAsync(`${local.siteOrigin}/`)).toMatchObject({ kind: "Started" });
      await expect(local.newTab).toHaveText("Site");
    }
    await local.askForNewTabAsync(`window.open("${told}")`);
    await expect(local.newTab).toHaveText("Told");
    expect(local.takeSenders()).toEqual(["GET cross-site linked=2"]);
    await local.actOnNewTabAsync("Reload");
    await expect.poll(() => local.takeSenders()).toEqual(["GET cross-site linked=2"]);
    for (const goBackAsync of [() => local.runInNewTabAsync("void setTimeout(() => history.back())"), () => local.actOnNewTabAsync("Back")]) {
      await local.leadNewTabAsync(`${local.siteOrigin}/`);
      await expect(local.newTab).toHaveText("Site");
      await goBackAsync();
      await expect(local.newTab).toHaveText("Told");
      expect(local.takeSenders(), "By the way back.").toEqual(["GET cross-site linked=2"]);
    }
    await local.runInNewTabAsync("void setTimeout(() => { location.href = \"/next\"; })");
    await expect(local.newTab).toHaveText("Next");
    await local.runInNewTabAsync("void setTimeout(() => history.back())");
    await expect(local.newTab).toHaveText("Told");
    expect(local.takeSenders(), "By the local page's own way back.").toEqual(["GET none own=1; linked=2"]);
    await local.runInNewTabAsync("void setTimeout(() => { location.href = \"/told\"; })");
    await expect.poll(() => local.takeSenders(), "By the local page's own link.").toEqual(["GET same-origin own=1; linked=2"]);
    for (const [script, sender] of [[`location.href = "${told}"`, "GET cross-site linked=2"], [form.replace("_blank", "_self"), sentForm]] as const) {
      await local.askForNewTabAsync(script);
      await expect(local.view, "In the tab itself.").toHaveText("Told");
      expect(local.takeSenders(), "In the tab itself.").toEqual([sender]);
      await local.openForPersonAsync(`${local.siteOrigin}/`);
      await expect(local.view).toHaveText("Site");
    }
  });
});

test.describe("a named network site in a browser with agents", () => {
  test.use({ permissionsModule: "notes", hostRules: WebViewCacheFixture.ARGUMENTS });

  test.beforeEach(async ({ mainProcess }) => {
    await mainProcess.prepareStartsAsync(application => WebViewCacheFixture.countAtAsync(application, "192.168.1.21"));
  });

  test("sends nothing before exact approval and sends the approved request once", async ({ local, mainProcess }) => {
    const origin = local.routerOrigin.replace("127.0.0.1", "office.test");
    const url = origin + "/report";
    const navigate = (): Promise<unknown> => PageBridgeFixture.payloadAsync(mainProcess.window, "pages.navigate", { view: 0, url });
    const allow = (networkSites: string[]): Promise<unknown> =>
      PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", { publicOrigins: [origin], networkSites });

    await allow([origin.replace("office.test", "elsewhere.test")]);
    expect(await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.control", { view: 0, isControlled: true })).toBeNull();
    expect(await navigate()).toEqual({ kind: "Refused", origin, isOnNetwork: true });
    expect(local.takeAsked()).toEqual([]);
    await allow([origin]);
    expect(await navigate()).toMatchObject({ kind: "Started" });
    await expect(local.view).toHaveText("Signed in");
    expect(local.takeAsked().filter(t => t === "/report")).toEqual(["/report"]);
  });

  test("counts only the person's link to another network site", async ({ local, mainProcess }) => {
    const origin = local.routerOrigin.replace("127.0.0.1", "office.test");
    const other = local.routerOrigin.replace("127.0.0.1", "reports.test");
    expect(await local.openForPersonAsync(origin + "/report")).toMatchObject({ kind: "Started" });
    await expect(local.view).toHaveText("Signed in");
    await local.runAsync(`document.body.innerHTML = '<a href="${other}/next" style="position:fixed;inset:0">Next</a>'`);
    await expect.poll(() => local.runAsync("document.elementFromPoint(20, 20)?.tagName")).toBe("A");
    await local.refuseAsync("document.querySelector('a').click()");
    expect(local.takeAsked().filter(t => t === "/next")).toEqual([]);

    expect(await new ViewPressFixture(mainProcess).pressAsync(null, 20, 20, "left")).toBe(true);
    await expect(local.view).toHaveText("Next");
    expect(local.takeAsked().filter(t => t === "/next")).toEqual(["/next"]);
  });

  test("uses the person's new-tab link once across fresh views", async ({ local, mainProcess }) => {
    const origin = local.routerOrigin.replace("127.0.0.1", "office.test");
    const other = local.routerOrigin.replace("127.0.0.1", "reports.test");
    const { window } = mainProcess;
    await local.openForPersonAsync(origin + "/report");
    await expect(local.view).toHaveText("Signed in");
    await local.runAsync(`document.body.innerHTML = '<a target="_blank" href="${other}/next" style="position:fixed;inset:0">Next</a>'`);
    await expect.poll(() => local.runAsync("document.elementFromPoint(20, 20)?.tagName")).toBe("A");
    await local.listenAsync("NewWindowRequested");
    expect(await new ViewPressFixture(mainProcess).pressAsync(null, 20, 20, "left")).toBe(true);
    const request = await window.evaluate(() => Reflect.get(globalThis, "next event"));
    expect(request).toMatchObject({ fromLink: true, address: other + "/next", linkPress: expect.any(String) });
    await expect(local.newTab).toHaveText("Next");
    expect(local.takeAsked().filter(t => t === "/next")).toEqual(["/next"]);

    await window.locator("h1[data-fixture-content^=pages-page-]").click();
    await CommandSearchFixture.searchAsync(window, "Open the inspecting page");
    await window.keyboard.press("Enter");
    const fresh = window.locator("[data-fixture-content=pages-page-inspecting] ~ [data-fixture-content=pages-view-0]");
    await expect(fresh).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(window, "pages.allow", { publicOrigins: [local.siteOrigin] });
    const view = await fresh.getAttribute("data-view") ?? String.empty;
    const details = JsonReader.fromValue(request);
    const repeated = await PageBridgeFixture.evaluateAsync(window, (bridge, [id, address, pageOrigin, press]) =>
      bridge.navigateWebView("pages", id, address, false, true, false, false, pageOrigin, undefined, false, press),
      [view, details.readString("address"), details.readNullableString("origin"), details.readString("linkPress")] as const);
    expect(repeated).toMatchObject({ kind: "Refused", origin: other });
    expect(local.takeAsked().filter(t => t === "/next")).toEqual([]);
  });

  test("stops an agent's redirect before the second site receives anything", async ({ local, mainProcess }) => {
    const origin = local.routerOrigin.replace("127.0.0.1", "office.test");
    const other = local.routerOrigin.replace("127.0.0.1", "reports.test");
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", { publicOrigins: [origin, other], networkSites: [origin] });
    expect(await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.control", { view: 0, isControlled: true })).toBeNull();
    expect(await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.navigate", { view: 0, url: origin + "/report" })).toMatchObject({ kind: "Started" });
    await expect(local.view).toHaveText("Signed in");

    expect(await local.refuseAsync("location.href = '/to-reports'")).toMatchObject({ origin: other, isRedirect: true, isOnNetwork: true });
    expect(local.takeAsked().filter(t => t !== "/favicon.ico")).toEqual(["/report", "/to-reports"]);
  });

  test("loads the first script, an approved frame's own script and a form on the original site", async ({ local, mainProcess }) => {
    const origin = local.routerOrigin.replace("127.0.0.1", "office.test");
    const other = local.routerOrigin.replace("127.0.0.1", "reports.test");
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", { publicOrigins: [], networkSites: [other] });
    expect(await local.openForPersonAsync(origin + "/office")).toMatchObject({ kind: "Started" });
    await expect(local.view).toHaveText("Office ready");
    await local.runAsync(`void (document.body.appendChild(document.createElement("iframe")).src = "${other}/reports")`);
    await expect.poll(() => local.readAsked()).toContain("/report-data.txt");
    await local.runAsync("document.forms[0].submit()");
    await expect(local.view).toHaveText("Told");
    expect(local.takeAsked().filter(t => t !== "/favicon.ico")).toEqual(["/office", "/office.js", "/report-data.txt", "/reports", "/reports.js", "/told by POST"]);
  });

  test("checks the document's resources, a second site's approval and a plain socket at the receiver", async ({ local, mainProcess }) => {
    const origin = local.routerOrigin.replace("127.0.0.1", "office.test");
    const other = local.routerOrigin.replace("127.0.0.1", "reports.test");
    expect(await local.openForPersonAsync(origin + "/report")).toMatchObject({ kind: "Started" });
    await expect(local.view).toHaveText("Signed in");
    expect(await local.readPictureAsync(origin + "/icon.svg")).toBe("shown");
    expect(await local.readPictureAsync(other + "/picture.svg")).toBe("blocked");
    expect(await local.runAsync(`new Promise(resolve => {
      const socket = new WebSocket("${origin.replace("http:", "ws:")}/socket");
      socket.onclose = () => resolve("closed");
    })`)).toBe("closed");
    expect(local.takeAsked().filter(t => t !== "/favicon.ico")).toEqual(["/icon.svg", "/report"]);

    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", { publicOrigins: [], networkSites: [other] });
    expect(await local.readPictureAsync(other + "/picture.svg")).toBe("shown");
    expect(local.takeAsked().filter(t => t !== "/favicon.ico")).toEqual(["/picture.svg"]);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", { publicOrigins: [], networkSites: [] });
    await expect.poll(() => local.readAddressAsync()).toBe("about:blank");
  });

  test("keeps the person's network page private until the host replaces it with a blank page", async ({ local, mainProcess }) => {
    const origin = local.routerOrigin.replace("127.0.0.1", "office.test");
    const control = (): Promise<boolean> => PageBridgeFixture.answerAsync(mainProcess.window, "pages.control", { view: 0, isControlled: true }).then(t => t.hasField("payload"));
    expect(await local.openForPersonAsync(origin + "/report")).toMatchObject({ kind: "Started" });
    await expect(local.view).toHaveText("Signed in");
    expect(await control()).toBe(false);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", { publicOrigins: [origin], networkSites: [origin] });
    expect(await control()).toBe(false);
    expect(await local.openForPersonAsync("about:blank")).toMatchObject({ kind: "Started" });
    await expect.poll(() => local.readAddressAsync()).toBe("about:blank");
    expect(await control()).toBe(true);
    expect(await local.actForPersonAsync("Back")).toMatchObject({ kind: "NoHistory" });
  });
});

test.describe("a site with a name in a browser app", () => {
  test.use({ hostRules: WebViewLocalFixture.NETWORK_ARGUMENTS });

  test("counts for a site whose own way back redirects to this computer as that site's request", async ({ local }) => {
    await local.openForPersonAsync(`${local.routerOrigin}/sign`);
    await expect(local.view).toHaveText("Signed");
    await local.openForPersonAsync(`${local.publicSiteOrigin}/`);
    await expect(local.view).toHaveText("Site");

    await local.askForNewTabAsync("window.open(\"/turn\")");
    await expect(local.newTab).toHaveText("Told");

    expect(local.takeSenders()).toEqual(["GET cross-site linked=2"]);
  });
});

for (const browserModule of [null, "pages"])
  test.describe(`a local address in an app with agents${browserModule === null ? "" : " that is a browser too"}`, () => {
    test.use({ browserModule, permissionsModule: "notes" });

    test("is refused, whoever asks", async ({ local }) => {
      const answer = await local.openForPersonAsync(`${local.routerOrigin}/`);
      await local.openForPersonAsync(`${local.siteOrigin}/`);
      await expect(local.view).toHaveText("Site");
      for (const script of ["location.href = \"/to-router\"", `location.href = "${local.routerOrigin}/link"`]) {
        await local.refuseAsync(script);
        await expect.poll(() => local.readAddressAsync()).toBe(`${local.siteOrigin}/`);
      }

      expect(answer).toEqual({ kind: "Refused", origin: local.routerOrigin });
      expect(local.takeAsked()).toEqual([]);
    });
  });
