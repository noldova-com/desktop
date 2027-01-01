/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { mkdtemp, realpath, rm } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import os from "node:os";
import path from "node:path";

import "@noldova/context.core";
import { expect, test } from "@playwright/test";

import { SystemKeyboard } from "./fixtures/system-keyboard.ts";
import { SystemMouse } from "./fixtures/system-mouse.ts";
import { UnattendedApp } from "./fixtures/unattended-app.fixture.ts";

const titles: ReadonlyMap<string, string> = new Map([["/page", "Front"], ["/behind", "Behind"], ["/side", "Side"]]);
const next = "Control+Tab";
const previous = "Control+Shift+Tab";
const toggleSide = process.platform === "darwin" ? "Meta+Alt+b" : "Control+Alt+b";

class TabSwitchKeys {
  private readonly server: Server;
  private readonly states: Map<string, string> = new Map();
  private readonly got: string[] = [];

  private constructor() {
    this.server = createServer((request, response) => {
      let body = String.empty;
      request.setEncoding("utf8").on("data", (t: string) => body += t).on("end", () => {
        const [kind, title, value] = body.split(" ");
        if (kind === "state" && title !== undefined && value !== undefined)
          this.states.set(title, value);
        if (kind === "key" && title !== undefined && value !== undefined)
          this.got.push(`${title} ${value}`);
        const pressed = kind === "press" && title !== undefined && value !== undefined ? SystemMouse.visitAsync(title, value) : Promise.resolve();
        void pressed.then(() => response.writeHead(200, { "Content-Type": "text/html" }).end(TabSwitchKeys.formatPage(titles.get(String(request.url)))),
          (error: unknown) => response.writeHead(500).end(String(error)));
      });
    });
  }

  public static async startAsync(): Promise<TabSwitchKeys> {
    const keys = new TabSwitchKeys();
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

  public readGot(title: string): readonly string[] {
    return this.got.filter(t => t.startsWith(`${title} `));
  }

  public async closeAsync(keys: string, closed: string, title: string): Promise<void> {
    this.states.delete(closed);
    await this.switchAsync(keys, title);
  }

  public async typeAsync(key: string, title: string): Promise<void> {
    const before = [...this.got];
    await SystemKeyboard.pressAsync(key);
    await expect.poll(() => this.got, { message: `${title} alone gets the ${key}`, timeout: 15_000 }).toEqual([...before, `${title} ${key}`]);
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
    </script>`;
  }
}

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

async function runAsync(script: string, checkAsync: (keys: TabSwitchKeys) => Promise<void>): Promise<void> {
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "tab-switch-keys-")));
  try {
    using keys = await TabSwitchKeys.startAsync();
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
