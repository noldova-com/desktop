/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer, type Server, type ServerResponse } from "node:http";
import { text } from "node:stream/consumers";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { type JSHandle, type Locator, type Page, expect } from "@playwright/test";

import { ElementNotVisibleException } from "../exceptions/element-not-visible.exception.ts";
import { ServerNotListeningException } from "../exceptions/server-not-listening.exception.ts";
import { Box } from "./box.ts";
import { CommandSearchFixture } from "./command-search.fixture.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";
import { SpellingCheckFixture } from "./spelling-check.fixture.ts";
import { ViewPressFixture } from "./view-press.fixture.ts";

export class WebViewMenuFixture {
  private static readonly HOST: string = "127.0.0.1";
  private static readonly HELD_PATH: string = "/held";
  private static readonly SENT_PATH: string = "/sent";
  private static readonly BROKEN_PATH: string = "/broken";
  private static readonly BROKEN_ANSWER: string = "HTTP/1.1 200 OK\r\nContent-Length: 1\r\nContent-Length: 2\r\n\r\n";
  private static readonly IMAGE: Buffer = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  private static readonly SOUND: Buffer = WebViewMenuFixture.createSound();
  private static readonly MENUS: string = "<!doctype html><title>Menus</title><body style=\"margin:0\">"
    + "<a href=\"/next\" style=\"position:absolute;left:0;top:0;width:90px;height:24px;font-size:16px\">Next page</a>"
    + "<img src=\"/dot.png\" style=\"position:absolute;left:0;top:26px;width:60px;height:50px\">"
    + "<input id=\"field\" value=\"size\" style=\"position:absolute;left:150px;top:0;width:100px;height:24px;box-sizing:border-box;font-size:14px\">"
    + "<iframe src=\"/player\" style=\"position:absolute;left:70px;top:26px;width:260px;height:50px;border:0\"></iframe>"
    + "<iframe id=\"other\" src=\"/empty\" style=\"position:absolute;left:0;top:200px;width:60px;height:40px;border:0\"></iframe>"
    + "<p id=\"own\" style=\"position:absolute;left:100px;top:0;width:40px;height:24px;margin:0\""
    + " oncontextmenu=\"event.preventDefault(); globalThis.owned = true\">Own</p></body>";
  private static readonly PICTURE: string = "<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"96\" height=\"64\"><rect width=\"96\" height=\"64\" fill=\"#bfe3f7\"/>"
    + "<circle cx=\"74\" cy=\"16\" r=\"8\" fill=\"#f7c948\"/><path d=\"M0 64V44q24-18 48-4t48-6v30z\" fill=\"#5a9e58\"/></svg>";
  private static readonly PAGES: ReadonlyMap<string, string> = new Map([
    ["/menus", WebViewMenuFixture.MENUS],
    ["/player", "<!doctype html><title>Player</title><body style=\"margin:0\">"
      + "<audio src=\"/tone.wav\" controls preload=\"auto\" style=\"width:250px;height:50px\"></audio></body>"],
    ["/fields", "<!doctype html><title>Fields</title><body style=\"margin:0;background:white\">"
      + "<input id=\"plain\" value=\"abcd\" style=\"display:block;width:180px;height:24px;box-sizing:border-box;font-size:14px\">"
      + "<div id=\"rich\" contenteditable style=\"height:24px;font-size:14px\"><b>abcd</b></div></body>"],
    ["/mixed", "<!doctype html><title>Mixed</title><body style=\"margin:0;background:white;font-size:14px\">"
      + "<div id=\"line\" style=\"height:24px\"><input id=\"first\" value=\"zz\" style=\"width:40px;box-sizing:border-box\">"
      + "<span id=\"words\">words here</span></div>"
      + "<div id=\"edge\" contenteditable style=\"height:24px\">ab<input id=\"inner\" value=\"zz\" style=\"width:40px;box-sizing:border-box\"></div>"
      + "<div id=\"shade\" contenteditable style=\"height:24px\"><span id=\"host\"></span>cd</div>"
      + "<script>document.getElementById(\"host\").attachShadow({ mode: \"open\" }).innerHTML = "
      + "\"<input value=zz style='width:60px;box-sizing:border-box'>\";</script></body>"],
    ["/design", "<!doctype html><title>Design</title><script>document.designMode = \"on\";</script>"
      + "<body style=\"margin:0;background:white;font-size:14px\">abcd</body>"],
    ["/body", "<!doctype html><title>Body</title><body contenteditable style=\"margin:0;height:70px;background:white;font-size:14px\">abcd</body>"],
    ["/garden", "<!doctype html><title>Garden</title><body style=\"margin:0;height:220px;background:white;color:#222;font:14px/20px sans-serif\">"
      + "<a href=\"/next\" style=\"position:absolute;left:12px;top:10px\">Plants for the shade</a>"
      + "<a href=\"/next\"><img src=\"/garden.svg\" style=\"position:absolute;left:12px;top:40px;width:96px;height:64px\"></a>"
      + "<p id=\"words\" style=\"position:absolute;left:124px;top:40px;width:190px;margin:0\">Roses like the morning sun</p>"
      + "<input id=\"field\" style=\"position:absolute;left:124px;top:76px;width:180px;height:26px;box-sizing:border-box;font-size:14px\"></body>"],
    ["/form", "<!doctype html><title>Form</title><body style=\"background:white\"><form method=\"post\" action=\"/sent\">"
      + "<input name=\"note\" value=\"ideas\"></form></body>"],
    ["/broken-form", "<!doctype html><title>Broken form</title><body style=\"background:white\"><form method=\"post\" action=\"/broken\">"
      + "<input name=\"note\" value=\"ideas\"></form></body>"],
    ["/find", "<!doctype html><title>Find</title><body style=\"margin:0;background:white;font-size:14px\">Roses"
      + "<input value=\"beds\" style=\"position:absolute;left:150px;top:40px;width:100px;height:24px;box-sizing:border-box\"></body>"],
    ["/empty", "<!doctype html><title>Empty</title>"]
  ]);

  private readonly server: Server;
  private readonly held: ServerResponse[];
  private readonly mainProcess: MainProcessFixture;
  private readonly window: Page;
  private readonly events: JSHandle<unknown[]>;
  private readonly view: string;
  private lastNumber: number = 0;
  public readonly sent: string[];
  public readonly origin: string;
  public readonly otherOrigin: string;

  private constructor(
    server: Server, held: ServerResponse[], sent: string[], mainProcess: MainProcessFixture, events: JSHandle<unknown[]>, view: string, port: number
  ) {
    this.server = server;
    this.held = held;
    this.sent = sent;
    this.mainProcess = mainProcess;
    this.window = mainProcess.window;
    this.events = events;
    this.view = view;
    this.origin = `http://${WebViewMenuFixture.HOST}:${port}`;
    this.otherOrigin = `http://localhost:${port}`;
  }

  public static async openAsync(mainProcess: MainProcessFixture, command: string = "Open the page"): Promise<WebViewMenuFixture> {
    const window = mainProcess.window;
    const view = window.locator("[data-fixture-content=pages-view-0]");
    const held: ServerResponse[] = [];
    const sent: string[] = [];
    const server = await WebViewMenuFixture.startServerAsync(held, sent);
    try {
      await expect(window.locator("[data-fixture-content=notes-list]")).toBeVisible();
      await CommandSearchFixture.searchAsync(window, command);
      await window.keyboard.press("Enter");
      await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
      const id = await view.getAttribute("data-view") ?? String.empty;
      const events = await WebViewMenuFixture.listenAsync(window);
      const menus = new WebViewMenuFixture(server, held, sent, mainProcess, events, id, WebViewMenuFixture.portOf(server));
      await PageBridgeFixture.payloadAsync(window, "pages.allow", [menus.origin, menus.otherOrigin]);
      await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${menus.origin}/menus` });
      await expect(view).toHaveText("Menus");
      const loaded = "document.querySelector(\"iframe\").contentDocument.querySelector(\"audio\")?.readyState ?? 0";
      await expect.poll(() => menus.readAsync(loaded)).toBeGreaterThan(0);
      await menus.waitUntilPlacedAsync();
      return menus;
    }
    catch (error) {
      await WebViewMenuFixture.stopServerAsync(server);
      throw error;
    }
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    this.mainProcess.acceptFailures(/^main: ALSA lib /u);
    this.release();
    await WebViewMenuFixture.stopServerAsync(this.server);
  }

  public get heldCount(): number {
    return this.held.length;
  }

  public get menu(): Locator {
    return this.window.locator(".cdk-overlay-container nol-menu.nol-place-menu");
  }

  public readAsync(script: string, frame: string | null = null, view: number = 0): Promise<unknown> {
    return this.mainProcess.application.evaluate(async ({ webContents }, [code, address, index]) => {
      const guest = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[index];
      const place = address === null ? guest?.mainFrame : guest?.mainFrame.framesInSubtree.filter(Boolean).find(t => t.url === address);
      return place === undefined ? null : await place.executeJavaScript(code) as unknown;
    }, [script, frame, view] as const);
  }

  public async keepBusyAsync(frame: string): Promise<void> {
    await this.mainProcess.application.evaluate(({ webContents }, [address, path]) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      const place = guest?.mainFrame.framesInSubtree.filter(Boolean).find(t => t.url === address);
      void place?.executeJavaScript(`{
        const request = new XMLHttpRequest();
        request.open("GET", ${JSON.stringify(path)}, false);
        request.send();
        globalThis.releasedWith = request.status;
      }`).catch(() => undefined);
    }, [frame, WebViewMenuFixture.HELD_PATH] as const);
    await expect.poll(() => this.held.length).toBe(1);
  }

  public release(): void {
    for (const response of this.held.splice(0))
      response.writeHead(200).end();
  }

  public async pressWhileBusyAsync(selector: string, busyFor: number): Promise<void> {
    await this.mainProcess.application.evaluate(({ webContents }, [row, time]) => {
      const window = webContents.getAllWebContents().find(t => t.getType() === "window");
      void window?.executeJavaScript(`document.querySelector(${JSON.stringify(row)}).click()`, true);
      const end = Date.now() + time;
      while (Date.now() < end);
    }, [selector, busyFor] as const);
  }

  public async openCommandsAsync(): Promise<void> {
    await this.mainProcess.application.evaluate(({ webContents }) => {
      const view = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0];
      view?.focus();
      for (const type of ["keyDown", "keyUp"] as const)
        view?.sendInputEvent({ type, keyCode: "P", modifiers: [process.platform === "darwin" ? "meta" : "control", "shift"] });
    });
  }

  public readFocusAsync(view: number = 0): Promise<string | null> {
    return this.mainProcess.application.evaluate(({ webContents }, index) =>
      webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[index]?.focusedFrame?.url ?? null, view);
  }

  public async typeAsync(text: string): Promise<void> {
    await this.mainProcess.application.evaluate(async ({ webContents }, typed) => {
      await webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]?.insertText(typed);
    }, text);
    expect(await this.readAsync(SpellingCheckFixture.SETTLED)).toBe(true);
  }

  public async pressAsync(x: number, y: number): Promise<void> {
    expect(await new ViewPressFixture(this.mainProcess).pressAsync(null, x, y, "right")).toBe(true);
  }

  public async clickAsync(x: number, y: number, button: "left" | "right" = "right"): Promise<void> {
    const edge = await this.readEdgeAsync();
    await this.window.mouse.click(edge.x + x, edge.y + y, { button });
  }

  public async readMenusAsync(): Promise<readonly JsonReader[]> {
    const kept = (await this.events.jsonValue()).map(t => JsonReader.fromValue(t));
    return kept.filter(t => t.readString("kind") === "ContextMenu").map(t => t.readObject("details").readObject("menu"));
  }

  public async readRefusedRequestsAsync(): Promise<readonly string[]> {
    const kept = (await this.events.jsonValue()).map(t => JsonReader.fromValue(t));
    return kept.filter(t => t.readString("kind") === "RequestRefused").map(t => t.readObject("details")).map(t => `${t.readString("request")} ${t.readString("origin")}`);
  }

  public async readDetailsAsync(kind: string): Promise<readonly string[]> {
    const kept = (await this.events.jsonValue()).map(t => JsonReader.fromValue(t));
    return kept.filter(t => t.readString("kind") === kind).map(t => JSON.stringify(t.readObject("details").toJson()));
  }

  public async isPdfHiddenAsync(): Promise<boolean> {
    const states = (await this.events.jsonValue()).map(t => JsonReader.fromValue(t)).filter(t => t.readString("kind") === "State");
    return states.at(-1)?.readObject("details").hasField("isPdfHidden") === true;
  }

  public async askAsync(x: number, y: number, isMouse: boolean = false): Promise<JsonReader> {
    const count = (await this.readMenusAsync()).length;
    await (isMouse ? this.clickAsync(x, y) : this.pressAsync(x, y));
    await expect.poll(async () => (await this.readMenusAsync()).length).toBe(count + 1);
    const menu = JsonReader.fromValue((await this.readMenusAsync()).at(-1)?.toJson());
    this.lastNumber = menu.readInteger("number");
    await this.closeAsync();
    const edge = await this.readEdgeAsync();
    expect(Math.abs(menu.readInteger("x") - edge.x - x)).toBeLessThanOrEqual(1);
    expect(Math.abs(menu.readInteger("y") - edge.y - y)).toBeLessThanOrEqual(1);
    return menu;
  }

  public async closeAsync(): Promise<void> {
    await expect(this.menu).toBeVisible();
    await this.window.keyboard.press("Escape");
    await expect(this.menu).toHaveCount(0);
  }

  public async showAsync(x: number, y: number): Promise<readonly string[]> {
    await this.clickAsync(x, y);
    await expect(this.menu).toBeVisible();
    this.lastNumber = (await this.readMenusAsync()).at(-1)?.readInteger("number") ?? 0;
    return await this.readRowsAsync();
  }

  public readRowsAsync(): Promise<readonly string[]> {
    return this.menu.locator(".nol-menu-item-label").allTextContents();
  }

  public async openGardenAsync(): Promise<void> {
    await this.window.locator("[data-fixture-content=pages-content]").evaluate(t => t.setAttribute("style", "min-height: 15rem"));
    await expect.poll(async () => (await this.readEdgeAsync()).height).toBeGreaterThan(220);
    await PageBridgeFixture.payloadAsync(this.window, "pages.navigate", { view: 0, url: `${this.origin}/garden` });
    await expect(this.window.locator("[data-fixture-content=pages-view-0]")).toHaveText("Garden");
    await expect.poll(() => this.readAsync("innerHeight")).toBeGreaterThan(220);
    await expect.poll(() => this.readAsync("performance.getEntriesByName(\"first-contentful-paint\").length")).toBeGreaterThan(0);
  }

  public actAsync(action: string, suggestion?: string): Promise<boolean> {
    return PageBridgeFixture.evaluateAsync(this.window, (t, [id, number, name, word]) => t.actOnWebViewMenu("pages", id, number, name, word),
      [this.view, this.lastNumber, action, suggestion] as const);
  }

  public giveFocusAndActAsync(action: string, suggestion?: string): Promise<boolean> {
    return PageBridgeFixture.evaluateAsync(this.window, (t, [id, number, name, word]) => {
      const [first] = document.querySelectorAll<HTMLElement>("webview");
      first?.focus();
      return t.actOnWebViewMenu("pages", id, number, name, word);
    }, [this.view, this.lastNumber, action, suggestion] as const);
  }

  public zoomAsync(factor: number): Promise<unknown> {
    return PageBridgeFixture.evaluateAsync(this.window, (t, [id, change]) => t.zoomWebView("pages", id, change), [this.view, factor] as const);
  }

  public async focusWindowAsync(): Promise<void> {
    const scrolled = await this.window.evaluate(() => {
      const kept = document.querySelector<HTMLInputElement>("#window-field");
      const field = kept ?? document.createElement("input");
      field.id = "window-field";
      field.value = "window";
      Object.assign(field.style, { position: "fixed", right: "0", bottom: "0" });
      document.body.append(field);
      field.focus();
      field.select();
      return document.documentElement.scrollTop;
    });
    expect(scrolled, "the window stays where it is, since a click sent into a page is told the place drawn last").toBe(0);
    await expect.poll(() => this.readFocusAsync()).toBeNull();
  }

  public readWindowFieldAsync(): Promise<string> {
    return this.window.locator("#window-field").inputValue();
  }

  public async addFrameAsync(origin: string, page: string = "/fields"): Promise<string> {
    const address = `${origin}${page}`;
    await this.readAsync(`new Promise(resolve => {
      document.getElementById("added")?.remove();
      const frame = document.createElement("iframe");
      frame.id = "added";
      frame.src = ${JSON.stringify(address)};
      frame.style = "position:absolute;left:0;top:0;width:140px;height:76px;border:0;z-index:1";
      frame.onload = () => resolve(true);
      document.body.append(frame);
    })`);
    return address;
  }

  private async waitUntilPlacedAsync(): Promise<void> {
    await expect(async () => {
      await this.askAsync(30, 50);
    }).toPass({ timeout: 20000 });
    await this.events.evaluate(events => events.splice(0));
  }

  private async readEdgeAsync(): Promise<Box> {
    const box = await this.window.locator("webview").first().boundingBox();
    if (Object.isNull(box))
      throw new ElementNotVisibleException();
    return new Box(box.x, box.y, box.width, box.height);
  }

  private static listenAsync(window: Page): Promise<JSHandle<unknown[]>> {
    return window.evaluateHandle(() => {
      const events: unknown[] = [];
      globalThis.desktop?.onWebViewEvent(t => {
        events.push(t);
      });
      return events;
    });
  }

  private static async startServerAsync(held: ServerResponse[], sent: string[]): Promise<Server> {
    const server = createServer((request, response) => {
      const page = WebViewMenuFixture.PAGES.get(request.url ?? String.empty);
      if (!Object.isUndefined(page))
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(page);
      else if (request.url === "/dot.png")
        response.writeHead(200, { "Content-Type": "image/png" }).end(WebViewMenuFixture.IMAGE);
      else if (request.url === "/garden.svg")
        response.writeHead(200, { "Content-Type": "image/svg+xml" }).end(WebViewMenuFixture.PICTURE);
      else if (request.url === "/tone.wav")
        response.writeHead(200, { "Content-Type": "audio/wav", "Content-Length": WebViewMenuFixture.SOUND.length }).end(WebViewMenuFixture.SOUND);
      else if (request.url === WebViewMenuFixture.HELD_PATH)
        held.push(response);
      else if ((request.url === WebViewMenuFixture.SENT_PATH || request.url === WebViewMenuFixture.BROKEN_PATH) && request.method === "POST")
        void text(request).then(body => {
          sent.push(body);
          if (request.url === WebViewMenuFixture.BROKEN_PATH && sent.length === 1)
            response.socket?.end(WebViewMenuFixture.BROKEN_ANSWER);
          else
            response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" })
              .end(`<!doctype html><title>Sent ${sent.length}</title><body style="background:white">Thank you.</body>`);
        });
      else
        response.writeHead(404).end();
    });
    server.listen(0, WebViewMenuFixture.HOST);
    await once(server, "listening");
    return server;
  }

  private static async stopServerAsync(server: Server): Promise<void> {
    server.closeAllConnections();
    server.close();
    await once(server, "close");
  }

  private static portOf(server: Server): number {
    const address = server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new ServerNotListeningException();
    return address.port;
  }

  private static createSound(): Buffer {
    const samples = 8000 * 30;
    const header = Buffer.alloc(44);
    header.write("RIFF", 0, "latin1");
    header.writeUInt32LE(36 + samples, 4);
    header.write("WAVEfmt ", 8, "latin1");
    header.writeUInt32LE(16, 16);
    header.writeUInt16LE(1, 20);
    header.writeUInt16LE(1, 22);
    header.writeUInt32LE(8000, 24);
    header.writeUInt32LE(8000, 28);
    header.writeUInt16LE(1, 32);
    header.writeUInt16LE(8, 34);
    header.write("data", 36, "latin1");
    header.writeUInt32LE(samples, 40);
    return Buffer.concat([header, Buffer.alloc(samples, 128)]);
  }
}
