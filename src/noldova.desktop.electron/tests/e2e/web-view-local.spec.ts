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
  test("opens with all its parts each time the person opens it, and moves within itself", async ({ local }) => {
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
    await local.runAsync("void (location.href = \"/next\")");
    await expect(local.view).toHaveText("Next");
  });

  test("gets nothing from the page that is being left for it", async ({ local }) => {
    for (let round = 0; round < 5; round++) {
      await local.openForPersonAsync(`${local.siteOrigin}/leave`);
      await expect(local.view).toHaveText("Site");
      await local.openForPersonAsync(`${local.routerOrigin}/home`);
      await expect(local.view).toHaveText("Router");
      await expect.poll(() => parts.filter(t => !local.readAsked().includes(t)), `The parts missing in round ${round}.`).toEqual([]);
    }

    expect(local.takeAsked().filter(t => t.startsWith("/leave"))).toEqual([]);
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
    expect(await local.goBackForPersonAsync()).toEqual({ kind: "Started" });
    await expect(local.view).toHaveText("Next");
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
