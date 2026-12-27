/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer, type Server, type ServerResponse } from "node:http";

import "@noldova/context.core";
import type { JsonReader } from "@noldova/context.json";
import { type JSHandle, expect } from "@playwright/test";

import { ServerNotListeningException } from "../exceptions/server-not-listening.exception.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";
import { PdfDocument } from "./pdf-document.ts";
import { WebViewMenuFixture } from "./web-view-menu.fixture.ts";

export class WebViewPrintFixture {
  private static readonly HOST: string = "127.0.0.1";
  private static readonly POLICY: string = "sandbox allow-scripts allow-same-origin";
  private static readonly EMPTY: string = "<!doctype html><title>Empty</title><body style=\"margin:0;background:white\">Frame</body>";
  private static readonly OPEN_PATH: string = "/plain";
  private static readonly HELD_PATH: string = "/held";
  private static readonly IGNORED: string = "Ignored call to 'print()'";
  private static readonly PASSED: string = "shown";
  private static readonly REFUSED: string = "refused";

  private readonly mainProcess: MainProcessFixture;
  private readonly menus: WebViewMenuFixture;
  private readonly server: Server;
  private readonly held: ServerResponse[];
  private readonly lines: JSHandle<string[]>;
  public readonly origin: string;
  public readonly otherOrigin: string;

  private constructor(mainProcess: MainProcessFixture, menus: WebViewMenuFixture, server: Server, held: ServerResponse[], lines: JSHandle<string[]>, port: number) {
    this.mainProcess = mainProcess;
    this.menus = menus;
    this.server = server;
    this.held = held;
    this.lines = lines;
    this.origin = `http://${WebViewPrintFixture.HOST}:${port}`;
    this.otherOrigin = `http://localhost:${port}`;
  }

  public static async withholdRuleAsync(mainProcess: MainProcessFixture, isOnlyOfFrames: boolean = false): Promise<void> {
    await mainProcess.application.evaluate(({ app }, isOnlyOfFrames) => {
      app.on("web-contents-created", (_event, contents) => {
        const send = contents.debugger.sendCommand.bind(contents.debugger);
        contents.debugger.sendCommand = (method: string, params?: { readonly source?: string; readonly worldName?: string }, session?: string) =>
          method === "Page.addScriptToEvaluateOnNewDocument" && (!isOnlyOfFrames || session !== undefined) && (params?.worldName === "noldova.prints" || params?.source?.includes("globalThis.print") === true)
            ? isOnlyOfFrames ? Promise.reject(new Error("refused")) : new Promise(() => undefined) : send(method, params, session);
      });
    }, isOnlyOfFrames);
  }

  public static async openAsync(mainProcess: MainProcessFixture, command?: string): Promise<WebViewPrintFixture> {
    const menus = await WebViewMenuFixture.openAsync(mainProcess, command);
    const held: ServerResponse[] = [];
    const server = createServer((request, response) => {
      const document = PdfDocument.find(request.url);
      if (request.url === "/held.png" || request.url === WebViewPrintFixture.HELD_PATH)
        held.push(response);
      else if (!Object.isNull(document))
        response.writeHead(200, { "Content-Type": "application/pdf" }).end(document);
      else
        response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", ...request.url === WebViewPrintFixture.OPEN_PATH ? {} : { "Content-Security-Policy": WebViewPrintFixture.POLICY } })
          .end(WebViewPrintFixture.createPage(request.url ?? String.empty, request.headers.host ?? String.empty));
    });
    server.listen(0, WebViewPrintFixture.HOST);
    await once(server, "listening");
    const address = server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new ServerNotListeningException();
    const lines = await mainProcess.application.evaluateHandle(({ webContents }) => {
      const kept: string[] = [];
      for (const guest of webContents.getAllWebContents().filter(t => t.getType() === "webview"))
        guest.on("console-message", event => {
          kept.push(event.message);
        });
      return kept;
    });
    const prints = new WebViewPrintFixture(mainProcess, menus, server, held, lines, address.port);
    await PageBridgeFixture.payloadAsync(mainProcess.window, "pages.allow", [prints.origin, prints.otherOrigin]);
    return prints;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    this.server.closeAllConnections();
    this.server.close();
    await once(this.server, "close");
    await this.menus[Symbol.asyncDispose]();
  }

  public async loadAsync(path: string, state: string = "complete", origin: string = this.origin): Promise<void> {
    await this.mainProcess.application.evaluate(async ({ webContents }, [address, isWhole]) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      if (guest === undefined)
        return;
      const loaded = new Promise<void>(resolve => {
        guest.once("did-navigate", () => {
          if (isWhole)
            guest.once("did-finish-load", () => resolve());
          else
            guest.once("dom-ready", () => resolve());
        });
      });
      void guest.mainFrame.executeJavaScript(`void (location.href = ${JSON.stringify(address)})`).catch(() => undefined);
      await loaded;
    }, [`${origin}${path}`, state === "complete"] as const);
    await expect.poll(() => this.menus.readAsync("`${location.pathname}${location.hash} ${document.readyState}`")).toBe(`${path} ${state}`);
  }

  public async addOtherFrameAsync(): Promise<string> {
    return await this.addUnpressedFrameAsync("/other", `${this.otherOrigin}/other`);
  }

  public async addButtonFrameAsync(): Promise<string> {
    return await this.addUnpressedFrameAsync("/button", `${this.otherOrigin}/button`);
  }

  public async addEarlyFrameAsync(): Promise<void> {
    await this.addFrameAsync("/early");
  }

  public async attachAgainAsync(): Promise<void> {
    await this.mainProcess.application.evaluate(async ({ webContents }) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      if (guest === undefined)
        return;
      const send = guest.debugger.sendCommand.bind(guest.debugger);
      const added = new Promise<void>(resolve => {
        guest.debugger.sendCommand = async (method: string, params?: { readonly worldName?: string }, session?: string) => {
          const answer: unknown = await send(method, params, session);
          if (params?.worldName === "noldova.prints")
            resolve();
          return answer;
        };
      });
      guest.debugger.detach();
      await added;
      guest.debugger.sendCommand = send;
    });
  }

  public async addNestedFrameAsync(): Promise<string> {
    return await this.addUnpressedFrameAsync("/holder", `${this.origin}/nested`);
  }

  public releaseImage(): void {
    for (const response of this.held.splice(0))
      response.writeHead(204).end();
  }

  public countHeldImages(): number {
    return this.held.length;
  }

  public async leaveForHeldPageAsync(): Promise<void> {
    await this.menus.readAsync(`void setTimeout(() => location.assign("${WebViewPrintFixture.HELD_PATH}"))`);
    await expect.poll(() => this.held.length).toBe(1);
  }

  public async releasePageAsync(path: string, isOpen: boolean): Promise<void> {
    for (const response of this.held.splice(0))
      response.writeHead(200, { "Content-Type": "text/html; charset=utf-8", ...isOpen ? {} : { "Content-Security-Policy": WebViewPrintFixture.POLICY } })
        .end(WebViewPrintFixture.createPage(path, String.empty));
    await expect.poll(() => this.mainProcess.application.evaluate(({ webContents }) =>
      webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]?.mainFrame.url)).toBe(`${this.origin}${WebViewPrintFixture.HELD_PATH}`);
  }

  public readAsync(script: string, frame: string | null = null, view: number = 0): Promise<unknown> {
    return this.menus.readAsync(script, frame, view);
  }

  public askAsync(x: number, y: number): Promise<JsonReader> {
    return this.menus.askAsync(x, y, true);
  }

  public actAsync(action: string): Promise<boolean> {
    return this.menus.actAsync(action);
  }

  public async succeedsAsync(method: string, payload: object): Promise<boolean> {
    return (await PageBridgeFixture.answerAsync(this.mainProcess.window, method, payload)).hasField("payload");
  }

  public async navigateAsync(view: number, path: string): Promise<void> {
    await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.navigate", { view, url: `${this.origin}${path}` });
  }

  public async controlAsync(isControlled: boolean, view: number = 0): Promise<void> {
    await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.control", { view, isControlled });
  }

  public async clickAsAgentAsync(x: number, y: number): Promise<void> {
    await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.click", { view: 0, x, y });
  }

  public async pressAsAgentAsync(x: number, y: number, frame: string): Promise<void> {
    await expect(async () => {
      await this.clickAsAgentAsync(x, y);
      expect(await this.menus.readAsync("navigator.userActivation.hasBeenActive", frame)).toBe(true);
    }).toPass({ timeout: 20_000 });
  }

  public async pressAsync(x: number, y: number, frame: string | null = null): Promise<void> {
    await expect(async () => {
      await this.mainProcess.window.locator("webview").first().click({ position: { x, y } });
      expect(await this.menus.readAsync("navigator.userActivation.hasBeenActive", frame)).toBe(true);
    }).toPass({ timeout: 20_000 });
  }

  public async printAsync(script: string, frame: string | null = null): Promise<readonly string[]> {
    await this.menus.readAsync(`${script}; console.log("asked")`, frame);
    return await this.readAnswersAsync();
  }

  public async readAnswersAsync(): Promise<readonly string[]> {
    await expect.poll(async () => (await this.lines.jsonValue()).includes("asked")).toBe(true);
    const lines = await this.lines.evaluate(kept => kept.splice(0));
    return lines.map(WebViewPrintFixture.describe).filter(t => t.length > 0);
  }

  public async printIgnoredAsync(script: string): Promise<readonly string[]> {
    await this.menus.readAsync(`${script}; console.log("asked")`);
    return await this.readIgnoredAsync();
  }

  public async readIgnoredAsync(): Promise<readonly string[]> {
    await expect.poll(async () => (await this.lines.jsonValue()).includes("asked")).toBe(true);
    return (await this.lines.evaluate(kept => kept.splice(0))).filter(t => t.startsWith(WebViewPrintFixture.IGNORED));
  }

  public acceptMissingRule(): readonly string[] {
    return this.mainProcess.acceptFailures(/has a page without its print rule|opens no dialogs until it is loaded again|loads a frame (with|without) its scripts/u);
  }

  public async peekAnswersAsync(): Promise<readonly string[]> {
    return (await this.lines.jsonValue()).map(WebViewPrintFixture.describe).filter(t => t.length > 0);
  }

  public async printEverywhereAsync(): Promise<readonly string[]> {
    await this.menus.readAsync(`new Promise(resolve => {
      const ask = frame => {
        frame.print();
        frame.document.execCommand("print");
      };
      const blank = document.createElement("iframe");
      const written = document.createElement("iframe");
      const inline = document.createElement("iframe");
      inline.srcdoc = "<p>Inline</p>";
      inline.onload = () => resolve(true);
      document.body.append(blank, written, inline);
      written.contentDocument.open();
      written.contentDocument.write("<p>Written</p>");
      written.contentDocument.close();
      [globalThis, document.getElementById("own").contentWindow, blank.contentWindow, written.contentWindow, inline.contentWindow].forEach(ask);
    })`);
    return await this.printAsync("null");
  }

  public readRefusedRequestsAsync(): Promise<readonly string[]> {
    return this.menus.readRefusedRequestsAsync();
  }

  public readDetailsAsync(kind: string): Promise<readonly string[]> {
    return this.menus.readDetailsAsync(kind);
  }

  public isPdfHiddenAsync(): Promise<boolean> {
    return this.menus.isPdfHiddenAsync();
  }

  public async readRuntimeEventsAsync(): Promise<string> {
    return JSON.stringify(await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.events", null));
  }

  private async addUnpressedFrameAsync(path: string, unpressed: string): Promise<string> {
    await this.addFrameAsync(path);
    expect(await this.menus.readAsync("navigator.userActivation.hasBeenActive", unpressed)).toBe(false);
    return unpressed;
  }

  private async addFrameAsync(path: string): Promise<void> {
    await this.menus.readAsync(`new Promise(resolve => {
      const frame = document.createElement("iframe");
      frame.src = ${JSON.stringify(`${this.otherOrigin}${path}`)};
      frame.style = "position:absolute;left:120px;top:0;width:200px;height:120px;border:0";
      frame.onload = () => resolve(true);
      document.body.append(frame);
    })`);
  }

  private static describe(this: void, line: string): string {
    if (line.startsWith(WebViewPrintFixture.IGNORED))
      return WebViewPrintFixture.PASSED;
    return line.startsWith("The print dialog stays closed") ? WebViewPrintFixture.REFUSED : String.empty;
  }

  private static createPage(path: string, host: string): string {
    const own = `http://${host.replace("localhost", WebViewPrintFixture.HOST)}`;
    if (path === "/page")
      return "<!doctype html><title>Prints</title><body style=\"margin:0;background:white\">"
        + "<button style=\"position:absolute;left:0;top:0;width:100px;height:40px\" onclick=\"print(); console.log('asked')\">Print</button>"
        + "<iframe id=\"own\" src=\"/empty\" style=\"position:absolute;left:0;top:60px;width:60px;height:40px;border:0\"></iframe></body>";
    if (path === "/holder")
      return `<!doctype html><title>Holder</title><body style="margin:0;background:white"><iframe src="${own}/nested" style="position:absolute;left:0;top:60px;width:60px;height:40px;border:0"></iframe></body>`;
    if (path === "/button")
      return "<!doctype html><title>Button</title><body style=\"margin:0;background:white\">"
        + "<button style=\"position:absolute;left:0;top:0;width:100px;height:40px\" onclick=\"print(); document.execCommand('print'); console.log('asked')\">Print</button></body>";
    if (path === "/curious")
      return `<!doctype html><title>Curious</title><script>
        const kept = sessionStorage.getItem("key");
        const take = port => port.addEventListener(sessionStorage.getItem("key"), event => event.preventDefault());
        const { MouseEvent: Press } = globalThis;
        globalThis.MouseEvent = class extends Press {
          constructor(name, options) {
            super(name, options);
            if (options?.relatedTarget) {
              sessionStorage.setItem("key", name);
              take(options.relatedTarget);
            }
          }
        };
        if (kept !== null) {
          document.addEventListener(kept, event => take(event.relatedTarget));
          document.dispatchEvent(new Event(kept + ".ask"));
        }
      </script>`;
    if (path === "/early")
      return "<!doctype html><title>Early</title><script>document.execCommand(\"print\"); console.log(\"asked\");</script>";
    if (path === "/slow")
      return "<!doctype html><title>Slow</title><body><script>print(); print();</script><img src=\"/held.png\"></body>";
    return WebViewPrintFixture.EMPTY;
  }
}
