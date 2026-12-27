/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import type { IncomingMessage, ServerResponse } from "node:http";

import "@noldova/context.core";
import { expect } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";
import { PdfDocument } from "./pdf-document.ts";
import { ViewPressFixture } from "./view-press.fixture.ts";
import { WebViewSessionsFixture } from "./web-view-sessions.fixture.ts";

interface IKeptEntry {
  readonly address: string;
  readonly pageState?: string;
}

export class WebViewFormsFixture {
  private static readonly NOTE: string = '<input id="note" name="note">';
  private static readonly PAGES: ReadonlyMap<string, string> = new Map([
    ["plain", ""],
    ["asks", "<script>addEventListener('beforeunload', event => event.preventDefault());</script>"],
    ["login", '<form><input id="secret" name="p" type="password"></form>'],
    ["shown", '<input id="secret" name="p" type="password"><script>isReady = false; setTimeout(() => { secret.type = "text"; isReady = true; }, 100);</script>'],
    ["replaced", '<input id="secret" name="p" type="password"><script>setTimeout(() => { secret.outerHTML = secret.outerHTML.replace("password", "text"); }, 3000);</script>'],
    ["card", '<label>Kartennummer <input id="secret" name="a1"></label>'],
    ["digits", '<textarea id="secret" name="a1"></textarea>'],
    ["split", '<input id="secret" name="a1" value="4111"><input name="a2" value="1111"><input name="a3" value="1111"><input name="a4" value="1111">'],
    ["code", '<input id="secret" name="cardCvc">'],
    ["once", '<input id="secret" name="a1" autocomplete="one-time-code">'],
    ["boxes", '<input id="secret" name="a1" maxlength="1"><input name="a2" maxlength="1"><input name="a3" maxlength="1"><input name="a4" maxlength="1">'],
    ["masked", '<input id="secret" name="a1" style="-webkit-text-security: disc">'],
    ["frame", '<iframe src="/form/inner"></iframe>'],
    ["other", '<iframe src="OTHER/form/inner"></iframe>'],
    ["inner", '<input id="secret" name="p" autocomplete="cc-number">'],
    ["written", '<iframe id="blank"></iframe><script>blank.contentDocument.open(); blank.contentDocument.write(\'<input id="secret" name="p" autocomplete="cc-number">\'); blank.contentDocument.close();</script>'],
    ["rewritten", `<script>isReady = false; setTimeout(() => { document.open(); document.write('<title>rewritten</title><input id="note" name="note"><input id="secret" name="p" autocomplete="cc-number">'); document.close(); isReady = true; }, 100);</script>`],
    ["open", '<x-field id="host"></x-field><script>customElements.define("x-field", class extends HTMLElement { static formAssociated = true; constructor() { super(); const root = this.attachShadow({ mode: "open" }); root.innerHTML = "<input type=password>"; const internals = this.attachInternals(); root.firstChild.oninput = () => internals.setFormValue(root.firstChild.value); } });</script>'],
    ["peeked", '<x-field id="host"></x-field><script>customElements.define("x-field", class extends HTMLElement { static formAssociated = true; constructor() { super(); const root = this.attachShadow({ mode: "open" }); root.innerHTML = "<input type=password><button>Show</button>"; const internals = this.attachInternals(); const [field, button] = root.children; button.onpointerdown = () => { field.type = "text"; }; field.oninput = () => internals.setFormValue(field.value); } });</script>'],
    ["editor", '<x-field id="host"></x-field><script>customElements.define("x-field", class extends HTMLElement { static formAssociated = true; constructor() { super(); const root = this.attachShadow({ mode: "open" }); root.innerHTML = "<div contenteditable></div><button>Bold</button><input type=checkbox><input type=hidden>"; const internals = this.attachInternals(); root.firstChild.oninput = () => internals.setFormValue(root.firstChild.textContent); } });</script>'],
    ["touched", '<iframe id="early" src="/form/plain"></iframe><script>early.contentWindow.isEarly = true;</script>'],
    ["closed", '<x-field id="host"></x-field><script>customElements.define("x-field", class extends HTMLElement { static formAssociated = true; constructor() { super(); this.attachShadow({ mode: "closed" }).innerHTML = "<input>"; this.attachInternals(); } });</script>'],
    ["tidy", '<x-field></x-field><x-note></x-note><script>customElements.define("x-field", class extends HTMLElement { static formAssociated = true; constructor() { super(); this.attachShadow({ mode: "open" }).innerHTML = "<input><button>Clear</button>"; } }); customElements.define("x-note", class extends HTMLElement { constructor() { super(); this.attachShadow({ mode: "closed" }); } });</script>'],
    ["ads", '<script>setInterval(() => { document.querySelector("iframe")?.remove(); const ad = document.createElement("iframe"); ad.src = "/form/plain"; document.body.append(ad); }, 700);</script>'],
    ["removed", '<iframe src="/form/plain"></iframe><script>addEventListener("load", () => document.querySelector("iframe").remove());</script>'],
    ["send", '<form id="send" method="post"><input id="secret" name="p" type="password"></form><iframe name="target" src="/form/plain"></iframe>'],
    ["links", '<input id="secret" name="p" autocomplete="cc-number"><a id="stay" href="/empty">Stay</a><a id="slow" href="/slow">Slow</a>']
  ]);

  private readonly mainProcess: MainProcessFixture;
  private readonly held: PromiseWithResolvers<void> = Promise.withResolvers<void>();
  private running: WebViewSessionsFixture | null = null;
  private shown: number = 0;

  private constructor(mainProcess: MainProcessFixture) {
    this.mainProcess = mainProcess;
  }

  public static async startAsync(mainProcess: MainProcessFixture): Promise<WebViewFormsFixture> {
    const fixture = new WebViewFormsFixture(mainProcess);
    fixture.running = await WebViewSessionsFixture.startAsync(mainProcess, (request, response) => fixture.respond(request, response));
    return fixture;
  }

  public get sessions(): WebViewSessionsFixture {
    if (Object.isNull(this.running))
      throw new Error("The forms' server has not started.");
    return this.running;
  }

  public async showAsync(page: string): Promise<void> {
    await this.sessions.navigateAsync(`form/${page}?${++this.shown}`);
    await expect(this.sessions.title).toHaveText(page);
    await expect.poll(() => this.sessions.runAsync("document.readyState === 'complete' && (globalThis.isReady ?? true)")).toBe(true);
  }

  public async pressInShadowAsync(selector: string): Promise<void> {
    await this.pressAsync(`document.getElementById("host").shadowRoot.querySelector(${JSON.stringify(selector)})`);
  }

  public async pressAsync(element: string): Promise<void> {
    await expect.poll(() => this.sessions.runAsync("performance.getEntriesByName('first-paint').length > 0"), "The engine drops a press before the page's first paint.").toBe(true);
    const [x, y] = await this.sessions.runAsync<readonly [number, number]>(
      `(() => { const box = ${element}.getBoundingClientRect(); return [Math.round(box.x + box.width / 2), Math.round(box.y + box.height / 2)]; })()`);
    expect(await new ViewPressFixture(this.mainProcess).pressAsync(null, x, y, "left")).toBe(true);
  }

  public answerSlow(): void {
    this.held.resolve();
  }

  public async writeNoteAsync(text: string): Promise<void> {
    await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.focus", { view: 0, id: "note" });
    await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.type", { view: 0, text });
    await this.mainProcess.application.evaluate(({ webContents }) => {
      const [view] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      view?.sendInputEvent({ type: "rawKeyDown", keyCode: "Shift" });
      view?.sendInputEvent({ type: "keyUp", keyCode: "Shift" });
    });
  }

  public async enterAsync(text: string, field: string = "document.getElementById('secret')"): Promise<void> {
    await expect.poll(() => this.runInFramesAsync(`(() => { const field = ${field}; if (!field) return false; field.focus(); return document.execCommand("insertText", false, ${JSON.stringify(text)}); })()`)).toContain(true);
  }

  public runInFramesAsync(script: string): Promise<readonly unknown[]> {
    return this.mainProcess.application.evaluate(({ webContents }, code) => {
      const [view] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      return Promise.all((view?.mainFrame.framesInSubtree.filter(Boolean) ?? []).map(t => t.executeJavaScript(code).catch(() => null)));
    }, script);
  }

  public async readFileAsync(): Promise<string> {
    const [file] = await this.sessions.listAsync();
    if (Object.isUndefined(file))
      return String.empty;
    return this.mainProcess.application.evaluate(async ({ app, safeStorage }, name) => {
      const { readFileSync } = process.getBuiltinModule("node:fs");
      const { join } = process.getBuiltinModule("node:path");
      return (await safeStorage.decryptStringAsync(readFileSync(join(app.getPath("sessionData"), "Partitions", name)))).result;
    }, file).catch(() => String.empty);
  }

  public async writeFileAsync(text: string): Promise<void> {
    const [file = String.empty] = await this.sessions.listAsync();
    await this.mainProcess.application.evaluate(async ({ app, safeStorage }, [name, content]) => {
      const { writeFileSync } = process.getBuiltinModule("node:fs");
      const { join } = process.getBuiltinModule("node:path");
      writeFileSync(join(app.getPath("sessionData"), "Partitions", name), await safeStorage.encryptStringAsync(content));
    }, [file, text] as const);
  }

  public async readKeptAsync(page: string): Promise<string> {
    const entry = (await this.readEntriesAsync()).findLast(t => new URL(t.address).pathname === `/form/${page}`);
    return entry === undefined ? "no entry" : WebViewFormsFixture.describe(entry);
  }

  public async readStatesAsync(): Promise<string> {
    return (await this.readEntriesAsync()).map(t => WebViewFormsFixture.describe(t)).join("|");
  }

  private async readEntriesAsync(): Promise<readonly IKeptEntry[]> {
    const text = await this.readFileAsync();
    const saved: { readonly entries: readonly IKeptEntry[] } = text.length === 0 ? { entries: [] } : JSON.parse(text);
    return saved.entries;
  }

  private static describe(entry: IKeptEntry): string {
    return entry.pageState === undefined ? "no state" : `state ${Buffer.from(entry.pageState, "base64").toString("latin1").replaceAll("\0", String.empty)}`;
  }

  private respond(request: IncomingMessage, response: ServerResponse): boolean {
    const url = new URL(request.url ?? "/", "http://page.test");
    request.resume();
    if (url.pathname === "/empty")
      response.writeHead(204).end();
    else if (url.pathname === "/see-other")
      response.writeHead(303, { Location: "/form/plain?seen" }).end();
    else if (url.pathname === "/again")
      response.writeHead(307, { Location: "/form/plain" }).end();
    else if (url.pathname === "/slow")
      void this.held.promise.then(() => this.answer(response, "plain"));
    else if (url.pathname.startsWith("/form/"))
      this.answer(response, url.pathname.slice("/form/".length));
    else
      return WebViewFormsFixture.answerPdf(response, url.pathname);
    return true;
  }

  private static answerPdf(response: ServerResponse, address: string): boolean {
    const document = PdfDocument.find(address);
    if (!Object.isNull(document))
      response.writeHead(200, { "Content-Type": "application/pdf" }).end(document);
    return !Object.isNull(document);
  }

  private answer(response: ServerResponse, page: string): void {
    const body = (WebViewFormsFixture.PAGES.get(page) ?? String.empty).replace("OTHER", this.sessions.otherOrigin);
    const dialogs = page === "asks" ? " allow-modals" : String.empty;
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", "Content-Security-Policy": `sandbox allow-scripts allow-same-origin allow-forms${dialogs}` })
      .end(`<!doctype html><title>${page}</title><body>${WebViewFormsFixture.NOTE}${body}`);
  }
}
