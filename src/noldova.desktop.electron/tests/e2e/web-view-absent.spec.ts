/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer } from "node:http";

import "@noldova/context.core";

import { CommandSearchFixture } from "./fixtures/command-search.fixture.ts";
import { expect, test } from "./fixtures/main-process-test.fixture.ts";
import { PageBridgeFixture } from "./fixtures/page-bridge.fixture.ts";
import { ViewPressFixture } from "./fixtures/view-press.fixture.ts";

test("a web view has no WebTransport, no service workers, no FedCM, no file pickers of its own and no number for the app's icon, in its page, its frames, a pop-up and its workers, while a plain window has the first two", async ({ mainProcess }) => {
  const window = mainProcess.window;
  const told: string[] = [];
  const server = createServer((request, response) => {
    const own = `http://${request.headers.host ?? String.empty}`;
    const tell = (name: string, value: string): string => `void fetch("${own}/told", { method: "POST", mode: "no-cors", body: "${name} " + ${value} });`;
    const kinds = (place: string): string => `[typeof ${place}.WebTransport, typeof ${place}.navigator.serviceWorker,
      ...["WebTransport", "ServiceWorker", "ServiceWorkerContainer", "ServiceWorkerRegistration", "IdentityCredential",
        "showOpenFilePicker", "showSaveFilePicker", "showDirectoryPicker"].filter(t => t in ${place}),
      ...["setAppBadge", "clearAppBadge"].filter(t => t in ${place}.navigator), "serviceWorker" in ${place}.navigator].join(" ")`;
    const inPage = (name: string): string => tell(name, kinds("globalThis"));
    const inWorker = (name: string): string => tell(name, "typeof WebTransport + \" \" + (\"serviceWorker\" in navigator)");
    const signIn = (name: string): string => `navigator.credentials.get({ identity: { providers: [{ configURL: "${own}/sign-in", clientId: "sample" }] } })
      .then(() => "given", t => t.name).then(t => { ${tell(name, "t")} });`;
    const hold = (code: string): string => `new Worker(URL.createObjectURL(new Blob([${JSON.stringify(code)}], { type: "text/javascript" })));`;
    const empty = (name: string): string => `{ const frame = document.createElement("iframe"); document.body.append(frame); ${tell(name, kinds("frame.contentWindow"))} }`;
    const texts = new Map([
      ["/page", `${inPage("page")} ${signIn("page-sign-in")} ${empty("empty-frame")}
        { const frame = document.createElement("iframe"); frame.srcdoc = "<script>" + ${JSON.stringify(inPage("written-frame"))} + "</" + "script>"; document.body.append(frame); }
        { const frame = document.createElement("iframe"); frame.allow = "identity-credentials-get";
          frame.src = "http://localhost:${request.socket.localPort}/frame"; document.body.append(frame); }
        new Worker("/file-worker"); new Worker("/module-worker", { type: "module" }); ${hold(inWorker("held-worker"))} ${hold(hold(inWorker("inner-worker")))}
        new Worker("/outer-worker"); new Worker("data:text/javascript," + encodeURIComponent(${JSON.stringify(inWorker("data-worker"))}));
        addEventListener("mousedown", () => { globalThis.popUp = window.open("/pop-up", "named", "width=300,height=200"); });`],
      ["/outer-worker", "new Worker(\"/nested-worker\");"],
      ["/frame", `${inPage("other-frame")} ${signIn("other-frame-sign-in")} new Worker("/frame-worker");`],
      ["/pop-up", `${inPage("pop-up")} ${signIn("pop-up-sign-in")} ${empty("pop-up-frame")}`]
    ]);
    let body = String.empty;
    request.setEncoding("utf8").on("data", (t: string) => body += t).on("end", () => {
      const path = request.url ?? String.empty;
      if (path === "/told")
        told.push(body);
      if (path === "/sign-in" || path.startsWith("/.well-known/"))
        told.push(`asked ${path}`);
      const isWorker = path.endsWith("-worker");
      response.writeHead(200, { "Content-Type": isWorker ? "text/javascript" : "text/html" })
        .end(isWorker ? texts.get(path) ?? inWorker(path.slice(1)) : `<!doctype html><title>Absent</title><body style="margin:0;height:100vh"><script>${texts.get(path) ?? String.empty}</script>`);
    });
  });
  server.listen(0);
  await once(server, "listening");
  try {
    const address = server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new Error("The server has no port.");
    const origin = `http://127.0.0.1:${address.port}`;
    await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
    await CommandSearchFixture.searchAsync(window, "Open the page");
    await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
    await window.keyboard.press("Enter");
    await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(window, "pages.allow", [origin, `http://localhost:${address.port}`]);
    expect(await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${origin}/page` })).toEqual({ kind: "Started", origin: null });
    await expect.poll(() => told.toSorted()).toEqual([
      ...["empty-frame", "other-frame", "page", "written-frame"].map(t => `${t} undefined undefined false`),
      ...["data-worker", "file-worker", "frame-worker", "held-worker", "inner-worker", "module-worker", "nested-worker"].map(t => `${t} undefined false`),
      ...["other-frame-sign-in", "page-sign-in"].map(t => `${t} NotSupportedError`)
    ].toSorted());

    await expect(async () => {
      expect(await new ViewPressFixture(mainProcess).pressAsync(null, 30, 250, "left")).toBe(true);
      await expect.poll(() => [...new Set(told.filter(t => t.startsWith("pop-up")))].toSorted(), { timeout: 2000 })
        .toEqual(["pop-up undefined undefined false", "pop-up-frame undefined undefined false", "pop-up-sign-in NotSupportedError"]);
    }).toPass({ timeout: 15_000 });
    expect(mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/).length).toBeGreaterThan(0);
    await mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null)?.close());
    await expect.poll(() => mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some(t => t.getParentWindow() !== null))).toBe(false);

    expect(await mainProcess.application.evaluate(async ({ BrowserWindow }, url) => {
      const other = new BrowserWindow({ show: false, webPreferences: { partition: "in-memory" } });
      await other.loadURL(url);
      const kind = await other.webContents.executeJavaScript("[typeof WebTransport, typeof navigator.serviceWorker, typeof ServiceWorkerContainer].join(\" \")");
      other.destroy();
      return String(kind);
    }, `${origin}/plain`)).toBe("function object function");
    expect(told.filter(t => t.startsWith("asked"))).toEqual([]);
    await mainProcess.checkpointAsync("web-view-absent");
  }
  finally {
    server.closeAllConnections();
    server.close();
  }
});
