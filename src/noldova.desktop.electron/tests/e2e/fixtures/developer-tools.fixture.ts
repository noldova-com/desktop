/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { expect } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";

interface IToolsBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly isShown: boolean;
  readonly index: number;
  readonly window: string;
}

export class DeveloperToolsFixture {
  private static readonly SCHEME: string = "devtools://";
  private static readonly ELEMENTS: string =
    `const all = root => [...root.querySelectorAll("*")].flatMap(t => [t, ...t.shadowRoot === null ? [] : all(t.shadowRoot)]);`;

  private readonly mainProcess: MainProcessFixture;

  public constructor(mainProcess: MainProcessFixture) {
    this.mainProcess = mainProcess;
  }

  public async keepStylesAsync(): Promise<void> {
    await this.mainProcess.application.evaluate(({ app }) => {
      const kept: string[] = [];
      Reflect.set(globalThis, "keptStyles", kept);
      app.on("web-contents-created", (_event, contents) => {
        const insert = contents.insertCSS.bind(contents);
        contents.insertCSS = (styles, options) => {
          kept.push(styles);
          return insert(styles, options);
        };
      });
    });
  }

  public readStylesAsync(): Promise<string> {
    return this.mainProcess.application.evaluate(() => String((Reflect.get(globalThis, "keptStyles") as readonly string[]).at(-1)));
  }

  public countAsync(): Promise<number> {
    return this.mainProcess.application.evaluate(({ webContents }, scheme) =>
      webContents.getAllWebContents().filter(t => t.getURL().startsWith(scheme)).length, DeveloperToolsFixture.SCHEME);
  }

  public readAsync(script: string): Promise<unknown> {
    return this.mainProcess.application.evaluate(async ({ webContents }, [code, scheme]) => {
      const tools = webContents.getAllWebContents().find(t => t.getURL().startsWith(scheme));
      return tools === undefined ? null : await tools.executeJavaScript(code) as unknown;
    }, [script, DeveloperToolsFixture.SCHEME] as const);
  }

  public async waitUntilOpenAsync(): Promise<void> {
    await expect.poll(() => this.countAsync(), { timeout: 20000 }).toBe(1);
    await expect.poll(() => this.findAsync(`all(document).filter(t => t.getAttribute("role") === "tab").length > 3`), { timeout: 60000 }).toBe(true);
  }

  public async waitUntilClosedAsync(): Promise<void> {
    await expect.poll(() => this.countAsync()).toBe(0);
  }

  public readSelectionAsync(): Promise<unknown> {
    return this.findAsync(`all(document).find(t => t.matches("li.selected") && t.getRootNode().host?.localName === "devtools-tree")
      ?.textContent.replaceAll("\\u200b", "") ?? ""`);
  }

  public async readTextAsync(): Promise<string> {
    return String(await this.findAsync(`all(document).filter(t => t.localName !== "style")
      .flatMap(t => [...t.childNodes].filter(u => u.nodeType === Node.TEXT_NODE)).map(t => t.data.trim()).join(" ")`));
  }

  public async keepRefusalsAsync(): Promise<void> {
    await this.readAsync(`(() => {
      const send = DevToolsAPI.dispatchMessage;
      globalThis.refusals = 0;
      DevToolsAPI.dispatchMessage = text => {
        refusals += String(text).includes("load nothing from the network") ? 1 : 0;
        return send.call(DevToolsAPI, text);
      };
    })()`);
  }

  public async followModeAsync(): Promise<void> {
    const page = this.mainProcess.application.windows().find(t => t.url().startsWith(DeveloperToolsFixture.SCHEME));
    expect(page).toBeDefined();
    await page?.emulateMedia({ colorScheme: null });
  }

  public async holdFontsAsync(): Promise<void> {
    await this.mainProcess.application.evaluate(({ BrowserWindow, webContents }) => {
      const session = BrowserWindow.getAllWindows()[0]?.webContents.session;
      const [page] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      if (session === undefined || page === undefined)
        return;
      const read = session.fetch.bind(session);
      const attach = page.setDevToolsWebContents.bind(page);
      const held = Promise.withResolvers<void>();
      const fonts = { session, page, held, reads: 0, attached: 0 };
      Reflect.set(globalThis, "heldFonts", fonts);
      session.fetch = async (...request) => {
        fonts.reads += 1;
        await held.promise;
        return await read(...request);
      };
      page.setDevToolsWebContents = contents => {
        fonts.attached += 1;
        attach(contents);
      };
      Reflect.set(globalThis, "passFonts", () => {
        session.fetch = read;
      });
    });
  }

  public readFontCountAsync(name: "attached" | "reads"): Promise<number> {
    return this.mainProcess.application.evaluate((_electron, key) => Number(Reflect.get(Reflect.get(globalThis, "heldFonts") as object, key)), name);
  }

  public async passLaterFontsAsync(): Promise<void> {
    await this.mainProcess.application.evaluate(() => (Reflect.get(globalThis, "passFonts") as () => void)());
  }

  public async releaseFontsAsync(): Promise<void> {
    await this.mainProcess.application.evaluate(() => (Reflect.get(globalThis, "heldFonts") as { readonly held: PromiseWithResolvers<void> }).held.resolve());
  }

  public readTitlesAsync(): Promise<readonly string[]> {
    return this.mainProcess.application.evaluate(({ BaseWindow }) => BaseWindow.getAllWindows().map(t => t.getTitle()));
  }

  public readBoxAsync(): Promise<IToolsBox | null> {
    return this.mainProcess.application.evaluate(({ BaseWindow }, scheme) => {
      for (const window of BaseWindow.getAllWindows())
        for (const view of window.contentView.children)
          if ("webContents" in view && (view.webContents as { getURL(): string } | undefined)?.getURL().startsWith(scheme) === true)
            return { ...view.getBounds(), isShown: view.getVisible(), index: window.contentView.children.indexOf(view), window: window.getTitle() };
      return null;
    }, DeveloperToolsFixture.SCHEME);
  }

  public coverAsync(): Promise<void> {
    return this.mainProcess.window.evaluate(() => {
      const backdrop = document.createElement("div");
      backdrop.className = "cdk-overlay-backdrop";
      backdrop.style.cssText = "position: fixed; inset: 0; pointer-events: none;";
      document.body.append(backdrop);
    });
  }

  public uncoverAsync(): Promise<void> {
    return this.mainProcess.window.evaluate(() => document.querySelector("body > .cdk-overlay-backdrop")?.remove());
  }

  public readPictureGapsAsync(): Promise<readonly number[]> {
    return this.mainProcess.window.evaluate(() => {
      const place = document.querySelector(".nol-web-view-tools > :last-child");
      const picture = place?.querySelector("img");
      if (place === null || !(picture instanceof HTMLImageElement) || picture.hidden)
        return [];
      const outer = place.getBoundingClientRect();
      const inner = picture.getBoundingClientRect();
      return [
        inner.left - Math.ceil(outer.left), inner.top - Math.ceil(outer.top), Math.floor(outer.right) - inner.right, Math.floor(outer.bottom) - inner.bottom,
        Math.min(picture.naturalWidth - inner.width, 0), inner.width * picture.naturalHeight / picture.naturalWidth - inner.height
      ].map(t => Math.abs(Math.round(t)));
    });
  }

  public dockAsync(view: string, dock: string): Promise<boolean> {
    return PageBridgeFixture.evaluateAsync(this.mainProcess.window, (t, [id, side]) => t.openDeveloperTools("pages", id, side), [view, dock] as const);
  }

  public async followStopsAsync(): Promise<void> {
    await this.readAsync(`(() => {
      const send = DevToolsAPI.dispatchMessage;
      globalThis.stops = [];
      DevToolsAPI.dispatchMessage = text => {
        const { method, params, sessionId } = JSON.parse(text);
        if (method === "Debugger.paused")
          stops.push({ sessionId, name: params.callFrames[0].functionName, caller: params.callFrames[1]?.location.scriptId });
        return send.call(DevToolsAPI, text);
      };
    })()`);
  }

  public async commandAsync(method: string, params: object): Promise<void> {
    await this.readAsync(`InspectorFrontendHost.sendMessageToBackend(JSON.stringify(
      { id: 900000 + Math.floor(performance.now()), method: ${JSON.stringify(method)}, params: ${JSON.stringify(params)}, sessionId: stops.at(-1).sessionId }))`);
  }

  public async stepIntoPastCallerAsync(): Promise<void> {
    const scriptId = await this.readAsync("stops.findLast(t => t.name === \"own\").caller");
    await this.commandAsync("Debugger.stepInto", {
      skipList: [{ scriptId, start: { lineNumber: 0, columnNumber: 0 }, end: { lineNumber: 1, columnNumber: 0 } }]
    });
  }

  public readStopsAsync(): Promise<unknown> {
    return this.readAsync("stops.map(t => t.name).join()");
  }

  public pressAsync(key: string): Promise<boolean> {
    return this.mainProcess.application.evaluate(({ webContents }, [keyCode, scheme]) => {
      const tools = webContents.getAllWebContents().find(t => t.getURL().startsWith(scheme));
      tools?.sendInputEvent({ type: "keyDown", keyCode });
      const isOpen = tools?.isDestroyed() === false;
      if (isOpen)
        tools.sendInputEvent({ type: "keyUp", keyCode });
      return isOpen;
    }, [key, DeveloperToolsFixture.SCHEME] as const);
  }

  public async pressInPageAsync(key: string): Promise<void> {
    await this.mainProcess.application.evaluate(({ webContents }, keyCode) => {
      const [page] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      page?.sendInputEvent({ type: "keyDown", keyCode });
      page?.sendInputEvent({ type: "keyUp", keyCode });
    }, key);
  }

  public openAsync(view: string): Promise<boolean> {
    return PageBridgeFixture.evaluateAsync(this.mainProcess.window, (t, id) => t.openDeveloperTools("pages", id), view);
  }

  public closeAsync(view: string): Promise<boolean> {
    return PageBridgeFixture.evaluateAsync(this.mainProcess.window, (t, id) => t.closeDeveloperTools("pages", id), view);
  }

  public async captureAsync(): Promise<Buffer> {
    const image = await this.mainProcess.application.evaluate(async ({ webContents }, scheme) => {
      const tools = webContents.getAllWebContents().find(t => t.getURL().startsWith(scheme));
      return (await tools?.capturePage())?.toPNG().toString("base64") ?? "";
    }, DeveloperToolsFixture.SCHEME);
    return Buffer.from(image, "base64");
  }

  private findAsync(expression: string): Promise<unknown> {
    return this.readAsync(`(() => { ${DeveloperToolsFixture.ELEMENTS} return ${expression}; })()`);
  }
}
