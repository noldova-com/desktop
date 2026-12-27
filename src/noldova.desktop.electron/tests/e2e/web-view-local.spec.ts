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

  test("opens when another site's page leads its tab there, and gives that page nothing else", async ({ local }) => {
    const router = local.routerOrigin;
    await local.openForPersonAsync(`${local.siteOrigin}/`);
    await expect(local.view).toHaveText("Site");

    const attempts = `Promise.all([
      fetch("${router}/fetch", { mode: "no-cors" }).then(() => "answered", () => "refused"),
      new Promise(resolve => { const image = new Image(); image.onload = () => resolve("shown"); image.onerror = () => resolve("refused"); image.src = "${router}/picture.svg"; }),
      new Promise(resolve => { const socket = new WebSocket("${router.replace("http:", "ws:")}/socket"); socket.onclose = () => resolve("closed"); }),
      new Promise(resolve => { const frame = document.createElement("iframe"); frame.onload = () => resolve("ended"); frame.src = "${router}/frame"; document.body.append(frame); }),
      new Promise(resolve => { const frame = document.createElement("iframe"); frame.onload = () => resolve("ended"); frame.src = "/to-router"; document.body.append(frame); }),
      fetch("/to-router", { mode: "no-cors" }).then(() => "answered", () => "refused")
    ])`;

    const refused = ["refused", "refused", "closed", "ended", "ended", "refused"];
    expect(await local.runAsync(attempts)).toEqual(refused);
    expect(local.takeAsked()).toEqual([]);
    await local.runAsync(`void setTimeout(() => { location.href = "${router}/hang"; })`);
    await expect.poll(() => local.readAsked()).toEqual(["/hang"]);
    expect(await local.runWhileLoadingAsync(attempts), "While the local address loads.").toEqual(refused);
    expect(local.takeAsked()).toEqual(["/hang"]);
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

    expect(await local.actForPersonAsync("Reload")).toEqual({ kind: "Started" });
    await expect.poll(() => local.readAsked()).toContain("/from-redirect");
    await local.openForPersonAsync(page);
    await expect.poll(() => local.readAddressAsync()).toBe(page);
    expect(await local.actForPersonAsync("Back")).toEqual({ kind: "Started" });
    await expect.poll(() => local.readAddressAsync()).toBe(back);
    await local.openForPersonAsync(page);
    await expect.poll(() => local.readAddressAsync()).toBe(page);
    await local.runAsync("void setTimeout(() => history.back())");
    await expect.poll(() => local.readAddressAsync()).toBe(back);
  });

  test("opens in a pop-up a site's page opens there, or that a site leads there, and gives the site nothing else", async ({ local, mainProcess }) => {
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
      expect(await local.runAsync(`fetch("${tool}/fetch", { mode: "no-cors" }).then(() => "answered", () => "refused")`)).toBe("refused");
      expect(local.takeAsked().filter(t => t !== "/favicon.ico")).toEqual(["/from-redirect"]);
      await local.closePopUpAsync();
    }
    mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/);
  });
});

test.describe("a new tab in a browser app", () => {
  test("opens a local address a site chose, as other browsers send it, with the form it sent, but no name", async ({ local }) => {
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
      expect(await local.leadNewTabAsync(`${local.siteOrigin}/`)).toEqual({ kind: "Started" });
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
    expect(await local.leadNewTabAsync("http://nas/")).toMatchObject({ kind: "Refused", origin: "http://nas" });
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

  named("counts for a site whose own way back redirects to this computer as that site's request", async ({ named: local }) => {
    await local.openForPersonAsync(`${local.routerOrigin}/sign`);
    await expect(local.view).toHaveText("Signed");
    await local.openForPersonAsync(`${local.publicSiteOrigin}/`);
    await expect(local.view).toHaveText("Site");

    await local.askForNewTabAsync("window.open(\"/turn\")");
    await expect(local.newTab).toHaveText("Told");

    expect(local.takeSenders()).toEqual(["GET cross-site linked=2"]);
  });

  named("is refused without a lookup to a page of another site, also by its way back", async ({ named: local }) => {
    await local.openForPersonAsync(`${local.siteOrigin}/`);
    await expect(local.view).toHaveText("Site");
    await local.takeLookupsAsync();

    const tried = await local.runAsync(`Promise.all([
      fetch("${local.namedOrigin}/fetch", { mode: "no-cors" }).then(() => "answered", () => "refused"),
      new Promise(resolve => { const socket = new WebSocket("${local.namedOrigin.replace("http:", "ws:")}/socket"); socket.onclose = () => resolve("closed"); }),
      new Promise(resolve => { const frame = document.createElement("iframe"); frame.onload = () => resolve("ended"); frame.src = "${local.namedOrigin}/frame"; document.body.append(frame); })
    ])`);
    for (const script of [`location.href = "${local.namedOrigin}/link"`, "location.href = \"/to-nas\""]) {
      await local.refuseAsync(script);
      await expect.poll(() => local.readAddressAsync(), script).toBe(`${local.siteOrigin}/`);
    }

    expect(await local.takeLookupsAsync()).toBe(0);
    expect(local.takeAsked()).toEqual([]);
    await local.openForPersonAsync(`${local.namedOrigin}/next`);
    await expect(local.view).toHaveText("Next");
    await local.openForPersonAsync(`${local.siteOrigin}/`);
    await expect(local.view).toHaveText("Site");
    await local.takeLookupsAsync();
    local.takeAsked();
    await local.refuseAsync("history.back()");

    expect(tried).toEqual(["refused", "closed", "ended"]);
    expect(await local.takeLookupsAsync()).toBe(0);
    expect(local.takeAsked()).toEqual([]);
  });
});

test.describe("a local address in another app", () => {
  test.use({ browserModule: null });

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
