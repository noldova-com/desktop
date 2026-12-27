/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { BuildVariantFixture } from "./fixtures/build-variant.fixture.ts";
import { expect, test as base } from "./fixtures/main-process-test.fixture.ts";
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
