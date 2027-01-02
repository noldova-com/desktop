/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { mkdtemp, realpath, rm, writeFile } from "node:fs/promises";
import { createServer, type Server, type ServerResponse } from "node:http";
import os from "node:os";
import path from "node:path";

import "@noldova/context.core";
import { expect, test } from "@playwright/test";

import { PdfDocument } from "./fixtures/pdf-document.ts";
import { SystemKeyboard } from "./fixtures/system-keyboard.ts";
import { SystemMouse } from "./fixtures/system-mouse.ts";
import { UnattendedApp } from "./fixtures/unattended-app.fixture.ts";

const titles: ReadonlyMap<string, string> = new Map([["/page", "Front"], ["/behind", "Behind"], ["/side", "Side"], ["/slow", "Slow"]]);
const next = "Control+Tab";
const previous = "Control+Shift+Tab";
const toggleSide = process.platform === "darwin" ? "Meta+Alt+b" : "Control+Alt+b";

const slowScript = `
      addEventListener("beforeprint", () => console.log("prints"));
      addEventListener("load", () => setTimeout(() => console.log("loaded")));
      addEventListener("keydown", event => { if (event.key === "p") print(); });
`;

class TabSwitchKeys {
  private readonly server: Server;
  private readonly states: Map<string, string> = new Map();
  private readonly got: string[] = [];
  private readonly shown: string[] = [];
  private readonly closed: Set<string> = new Set();
  private readonly prints: string[] = [];
  private readonly held: ServerResponse[] = [];
  private awaited: string | null = null;

  private readonly root: string;

  private constructor(root: string) {
    this.root = root;
    this.server = createServer((request, response) => {
      let body = String.empty;
      request.setEncoding("utf8").on("data", (t: string) => body += t).on("end", () => {
        const [kind, title, value] = body.split(" ");
        if (kind === "state" && title !== undefined && value !== undefined && !this.closed.has(title))
          this.states.set(title, value);
        if (kind === "print" && title !== undefined)
          this.prints.push(title);
        if (request.url === "/held.png") {
          this.held.push(response);
          return;
        }
        if (request.url === PdfDocument.PRINTING_PATH) {
          response.writeHead(200, { "Content-Type": "application/pdf" }).end(PdfDocument.find(request.url));
          return;
        }
        if (kind === "key" && title !== undefined && value !== undefined)
          this.got.push(`${title} ${value}`);
        const acted = kind === "press" && title !== undefined && value !== undefined ? SystemMouse.visitAsync(title, value)
          : kind === "shown" && title !== undefined ? this.noteShownAsync(title) : Promise.resolve();
        void acted.then(() => response.writeHead(200, { "Content-Type": "text/html" }).end(request.url === "/slow-frame" ? slowFrame : TabSwitchKeys.formatPage(titles.get(String(request.url)))),
          (error: unknown) => response.writeHead(500).end(String(error)));
      });
    });
  }

  public static async startAsync(root: string): Promise<TabSwitchKeys> {
    const keys = new TabSwitchKeys(root);
    keys.server.listen(0, "127.0.0.1");
    await once(keys.server, "listening");
    return keys;
  }

  public get address(): string {
    const address = this.server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new Error("The server has no port.");
    return `http://127.0.0.1:${address.port}`;
  }

  public [Symbol.dispose](): void {
    this.server.closeAllConnections();
    this.server.close();
  }

  public async switchAsync(keys: string, title: string): Promise<void> {
    await SystemKeyboard.pressAsync(keys);
    await this.expectKeyboardAsync(title);
  }

  public async expectKeyboardAsync(title: string): Promise<void> {
    await expect.poll(() => [...this.states].filter(([, state]) => state.endsWith("+focused")).map(([t]) => t), { message: `${title} alone has the keyboard`, timeout: 15_000 }).toEqual([title]);
  }

  public async finishLoadAsync(refusals: number): Promise<void> {
    await expect.poll(() => this.held.length, { message: "the page still loads", timeout: 15_000 }).toBe(1);
    for (const response of this.held.splice(0))
      response.writeHead(404).end();
    await expect.poll(() => this.prints, { message: "the page loads and prints nothing", timeout: 15_000 }).toContain("loaded");
    await expect.poll(() => [...this.prints].sort(), { message: "each print is refused once", timeout: 15_000 }).toEqual(["loaded", ...new Array<string>(refusals).fill("refused")]);
  }

  public readPrints(): readonly string[] {
    return this.prints;
  }

  public readGot(title: string): readonly string[] {
    return this.got.filter(t => t.startsWith(`${title} `));
  }

  public async closeAsync(keys: string, closed: string, title: string): Promise<void> {
    this.closed.add(closed);
    this.states.delete(closed);
    await this.switchAsync(keys, title);
  }

  public async typeAsync(key: string, title: string): Promise<void> {
    const before = [...this.got];
    await SystemKeyboard.pressAsync(key);
    await expect.poll(() => this.got, { message: `${title} alone gets the ${key}`, timeout: 15_000 }).toEqual([...before, `${title} ${key}`]);
  }

  public async switchAndTypeAsync(keys: string, key: string, title: string): Promise<void> {
    const before = [...this.got];
    const file = path.join(this.root, `shown-${key}`);
    const count = this.shown.length;
    this.awaited = file;
    await SystemKeyboard.pressAsync(keys, { file, keys: key });
    expect(this.shown.slice(count)).toEqual([title]);
    await expect.poll(() => this.got, { message: `${title} alone gets the ${key} typed as it shows`, timeout: 15_000 }).toEqual([...before, `${title} ${key}`]);
  }

  private async noteShownAsync(title: string): Promise<void> {
    const file = this.awaited;
    this.awaited = null;
    this.shown.push(title);
    if (!Object.isNull(file))
      await writeFile(file, String.empty);
  }

  private static formatPage(title: string | undefined): string {
    return Object.isUndefined(title) ? String.empty : `<!doctype html><title>${title}</title><p>${title}</p><script>
      let said;
      let sent = Promise.resolve();
      const say = text => { sent = sent.then(() => fetch("/said", { method: "POST", body: text })); };
      const tell = () => {
        const state = document.visibilityState + (document.hasFocus() ? "+focused" : "");
        if (state !== said)
          say("state ${title} " + (said = state));
      };
      for (const type of ["focus", "blur"])
        addEventListener(type, tell);
      document.addEventListener("visibilitychange", tell);
      addEventListener("keydown", event => { if (event.key.length === 1 && !event.ctrlKey && !event.metaKey) say("key ${title} " + event.key.toLowerCase()); });
      tell();
      ${title === "Slow" ? slowScript : String.empty}
    </script>${title === "Slow" ? "<iframe src=\"/slow-frame\"></iframe>" : String.empty}`;
  }
}

const slowFrame = "<!doctype html><script>addEventListener('beforeprint', () => console.log('prints'));</script><img src=\"/held.png\">";
const loadSlow = `
  const slow = webContents.getAllWebContents().find(t => t.getURL() === address + "/behind");
  slow.on("console-message", ({ message }) => {
    const print = message.startsWith("The print dialog stays closed") ? "refused" : ["loaded", "prints"].find(t => t === message);
    if (print !== undefined)
      void fetch(address + "/said", { method: "POST", body: "print " + print });
  });
  await run(\`desktop.navigateWebView("pages", \${JSON.stringify(shownbehind)}, \${JSON.stringify(address + "/slow")}, false)\`);
  const readSlowAsync = () => Promise.all(slow.mainFrame.framesInSubtree.map(t => t.executeJavaScript("[location.pathname, document.hidden, document.readyState !== 'complete'].join()")));
  await untilAsync("slow page", async () => (await readSlowAsync()).join(" ") === "/slow,true,true /slow-frame,true,true");
`;
const printSlow = "await Promise.all(slow.mainFrame.framesInSubtree.map(t => t.executeJavaScript('print()')));";

const open = (start: string, content: string, address: string): string => `
  ${start}
  const shown${address} = await untilAsync("${address} view", () => run(${JSON.stringify(`document.querySelector('[data-tab-content="${content}"] [data-fixture-content=pages-view-0]')?.getAttribute("data-view")`)}));
  await askAsync("pages.allow", [address, other]);
  const answer${address} = await run(\`desktop.navigateWebView("pages", \${JSON.stringify(shown${address})}, \${JSON.stringify(address + "/${address}")}, false)\`);
  if (answer${address}?.kind !== "Started")
    throw new Error("The ${address} page didn't start: " + JSON.stringify(answer${address}));
  await untilAsync("${address} loaded", () => webContents.getAllWebContents().find(t => t.getURL() === address + "/${address}" && !t.isLoading()));
`;
const openBehind = open("await run('dispatchEvent(new Event(\"pages-open-behind\"))');", "document/pages.page/behind", "behind");
const openSide = open("await runCommandAsync(\"Open the side page\", \"pages.openSide\");", "view/pages.side/1", "side");
const toFront = `
  app.focus({ steal: true });
  window.moveTop();
  window.focus();
  await untilAsync("front", () => window.isFocused());
  const { screen } = require("electron");
  const middle = await run(${JSON.stringify(`(() => { const { x, y, width, height } = document.querySelector('[data-tab-content="document/pages.page/1"] webview').getBoundingClientRect(); return { x: x + width / 2, y: y + height / 2 }; })()`)});
  const content = window.getContentBounds();
  const [at, back] = [{ x: Math.round(content.x + middle.x), y: Math.round(content.y + middle.y) }, screen.getCursorScreenPoint()]
    .map(t => process.platform === "darwin" ? t : screen.dipToScreenPoint(t)).map(t => Math.round(t.x) + "," + Math.round(t.y));
  const press = await fetch(address + "/press", { method: "POST", body: ["press", at, back].join(" ") });
  if (!press.ok)
    throw new Error("The press failed: " + await press.text());
  await untilAsync("pressed", () => page.focusedFrame?.url === address + "/page");
`;
const enter = (content: string, address: string): string => `
  await run(${JSON.stringify(`document.querySelector('[data-tab-content="${content}"] webview').focus({ preventScroll: true })`)});
  await untilAsync("${address} entered", () => run(${JSON.stringify(`document.activeElement === document.querySelector('[data-tab-content="${content}"] webview')`)}));
`;

const tellShown = `
  void (async () => {
    for (const [title, content] of [["Behind", "behind"], ["Front", "1"], ["Behind", "behind"], ["Front", "1"]]) {
      await run(\`new Promise(resolve => {
        const look = () => document.querySelector('[data-tab-content="document/pages.page/\${content}"] webview')?.checkVisibility({ visibilityProperty: true }) ? resolve(true) : requestAnimationFrame(look);
        look();
      })\`);
      await fetch(address + "/shown", { method: "POST", body: "shown " + title });
    }
  })().catch(error => process.stdout.write("SHOWN " + error.message + "\\n"));
`;

const printBehind = `
  const guest = webContents.getAllWebContents().find(t => t.getURL() === address + "/behind");
  const lines = [];
  guest.on("console-message", event => lines.push(event.message));
  await guest.mainFrame.executeJavaScript("addEventListener('beforeprint', () => console.log('prints')); print(); document.execCommand('print')");
  await untilAsync("both prints refused", () => lines.filter(t => t.startsWith("The print dialog stays closed")).length === 2);
  if (lines.includes("prints"))
    throw new Error("The page behind prints.");
`;

const openPrintingPdf = `
  await run("globalThis.states = []; void desktop.onWebViewEvent(t => { if (t.kind === 'State') states.push(t.details); })");
  const printing = address + "${PdfDocument.PRINTING_PATH}";
  await run(\`desktop.navigateWebView("pages", \${JSON.stringify(shownbehind)}, \${JSON.stringify(printing)}, false)\`);
  await untilAsync("the PDF behind", () => run(\`states.some(t => t.address === \${JSON.stringify(printing)} && !t.isLoading)\`));
  const pdf = webContents.getAllWebContents().find(t => t.getURL() === printing);
  if (pdf.mainFrame.framesInSubtree.some(t => t.url.startsWith("chrome-extension:")))
    throw new Error("The PDF behind has its viewer.");
`;

async function runAsync(script: string, checkAsync: (keys: TabSwitchKeys) => Promise<void>): Promise<void> {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "tab-switch-keys-")));
  try {
    using keys = await TabSwitchKeys.startAsync(root);
    await new UnattendedApp(root, keys.address, keys.address).runAsync(script, () => checkAsync(keys));
  }
  finally {
    await rm(root, { recursive: true, force: true, maxRetries: 10 });
  }
}

test("the page in front gets the system's keys after each switch by keyboard", async () => {
  test.setTimeout(240_000);
  await runAsync(`${openBehind}${toFront}`, async keys => {
    for (const [by, title, key] of [[next, "Behind", "a"], [previous, "Front", "b"], [next, "Behind", "c"], [previous, "Front", "d"]] as const) {
      await keys.switchAsync(by, title);
      await keys.typeAsync(key, title);
    }
  });
});

test("the page that just got the keyboard sees neither a missed nor a matched second press", async () => {
  test.setTimeout(240_000);
  const bind = `
    const saved = await askAsync("desktop.setSetting", { name: "desktop.keyBindings", value: { "desktop.previousTab": "Mod+E D" } });
    if (saved.kind !== "Response")
      throw new Error("The shortcut was not saved.");
  `;
  await runAsync(`${openBehind}${bind}${toFront}`, async keys => {
    const first = process.platform === "darwin" ? "Meta+e" : "Control+e";
    await keys.switchAsync(next, "Behind");
    await SystemKeyboard.pressAsync(first);
    await SystemKeyboard.pressAsync("g");
    await keys.typeAsync("a", "Behind");
    await SystemKeyboard.pressAsync(first);
    await keys.switchAsync("d", "Front");
    await keys.typeAsync("b", "Front");

    expect(keys.readGot("Behind")).toEqual(["Behind a"]);
    expect(keys.readGot("Front")).toEqual(["Front b"]);
  });
});

test("the page in front gets a key typed as soon as the window shows its tab, before its page says that it has the keyboard", async () => {
  test.setTimeout(240_000);
  await runAsync(`${openBehind}${toFront}${tellShown}`, async keys => {
    for (const [by, title, key] of [[next, "Behind", "a"], [previous, "Front", "b"], [next, "Behind", "c"], [previous, "Front", "d"]] as const)
      await keys.switchAndTypeAsync(by, key, title);
  });
});

test("a page beside another gets the system's keys, and the page in front gets them once the panel is hidden", async () => {
  test.setTimeout(240_000);
  await runAsync(`${openBehind}${openSide}${toFront}${enter("document/pages.page/1", "page")}${enter("view/pages.side/1", "side")}`, async keys => {
    await keys.expectKeyboardAsync("Side");
    await keys.typeAsync("e", "Side");

    await keys.closeAsync(toggleSide, "Side", "Front");
    await keys.typeAsync("f", "Front");
    await keys.switchAsync(next, "Behind");
    await keys.typeAsync("g", "Behind");

    expect(keys.readGot("Side")).toEqual(["Side e"]);
  });
});

test("a page behind another opens no print dialog, and the page in front keeps the keyboard", async () => {
  test.setTimeout(240_000);
  await runAsync(`${openBehind}${toFront}${printBehind}`, async keys => {
    await keys.expectKeyboardAsync("Front");
    await keys.typeAsync("a", "Front");
  });
});

test("a PDF that prints itself opens no print dialog behind another tab, and the page in front keeps the keyboard", async () => {
  test.setTimeout(240_000);
  await runAsync(`${openBehind}${toFront}${openPrintingPdf}`, async keys => {
    await keys.expectKeyboardAsync("Front");
    await keys.typeAsync("a", "Front");
  });
});

test("a page that asked for the print dialog behind while it loaded opens none once it's in front and loaded", async () => {
  test.setTimeout(240_000);
  await runAsync(`${openBehind}${toFront}${loadSlow}${printSlow}`, async keys => {
    await expect.poll(() => keys.readPrints()).toEqual(["refused", "refused"]);
    await keys.switchAsync(next, "Slow");
    await keys.finishLoadAsync(2);
  });
});

test("a page that asked for the print dialog in front while it loaded opens none when it's behind by then", async () => {
  test.setTimeout(240_000);
  await runAsync(`${openBehind}${toFront}${loadSlow}`, async keys => {
    await keys.switchAsync(next, "Slow");
    await keys.typeAsync("p", "Slow");
    await keys.switchAsync(previous, "Front");
    expect(keys.readPrints()).toEqual([]);
    await keys.finishLoadAsync(1);
    await keys.typeAsync("a", "Front");
  });
});
