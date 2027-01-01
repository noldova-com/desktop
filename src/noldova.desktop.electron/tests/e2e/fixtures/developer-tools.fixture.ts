/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { expect } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";

interface IToolsPlace {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

interface IToolsBox extends IToolsPlace {
  readonly isShown: boolean;
  readonly index: number;
  readonly window: string;
}

interface IToolsButton {
  readonly fill: string;
  readonly contrast: number;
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
        contents.insertCSS = async (styles, options) => {
          kept.push(styles);
          const key = await insert(styles, options);
          Reflect.set(globalThis, "keptStylesKey", key);
          return key;
        };
      });
    });
  }

  public readStylesAsync(): Promise<string> {
    return this.mainProcess.application.evaluate(() => String((Reflect.get(globalThis, "keptStyles") as readonly string[]).at(-1)));
  }

  public async dropStylesAsync(): Promise<void> {
    await this.mainProcess.application.evaluate(async ({ webContents }, scheme) => {
      const tools = webContents.getAllWebContents().find(t => t.getURL().startsWith(scheme));
      await tools?.removeInsertedCSS(String(Reflect.get(globalThis, "keptStylesKey")));
    }, DeveloperToolsFixture.SCHEME);
  }

  public async readColorsAsync(names: readonly string[]): Promise<ReadonlyMap<string, string>> {
    const read = JsonReader.fromValue(await this.readAsync(`(() => {
      const probe = document.body.appendChild(document.createElement("p"));
      const colors = {};
      for (const name of ${JSON.stringify(names)}) {
        probe.style.color = \`var(\${name})\`;
        colors[name] = getComputedStyle(probe).color;
      }
      probe.remove();
      return colors;
    })()`));
    return new Map(names.map(t => [t, read.readString(t)]));
  }

  public static findTranslucent(colors: ReadonlyMap<string, string>): readonly string[] {
    return [...colors].filter(([, color]) => /rgba|\//u.test(color)).map(([name]) => name);
  }

  public async openPanelAsync(panel: string): Promise<void> {
    await expect.poll(() => this.findAsync(`(() => {
      const tab = all(document).find(t => t.id === ${JSON.stringify(`tab-${panel}`)});
      tab?.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      return tab?.getAttribute("aria-selected") ?? null;
    })()`)).toBe("true");
  }

  public async moveToAsync(label: string | null, type: "mouseMove" | "mouseDown" | "mouseUp" = "mouseMove"): Promise<void> {
    const { x, y, width, height } = Object.isNull(label) ? { x: 300, y: 150, width: 0, height: 0 } : await this.readPlaceAsync(label);
    await this.mainProcess.application.evaluate(({ webContents }, [kind, left, top, scheme]) => {
      const tools = webContents.getAllWebContents().find(t => t.getURL().startsWith(scheme));
      tools?.sendInputEvent({ type: kind, x: left, y: top, button: "left", clickCount: 1 });
    }, [type, Math.round(x + width / 2), Math.round(y + height / 2), DeveloperToolsFixture.SCHEME] as const);
  }

  public async focusAsync(label: string): Promise<void> {
    await this.pressAsync("Tab");
    await this.findAsync(`${DeveloperToolsFixture.formatButton(label)}.focus()`);
  }

  public matchesAsync(label: string, selector: string): Promise<unknown> {
    return this.findAsync(`${DeveloperToolsFixture.formatButton(label)}?.matches(${JSON.stringify(selector)}) ?? null`);
  }

  public async readButtonAsync(label: string): Promise<IToolsButton> {
    const { x, y, width, height } = await this.readPlaceAsync(label);
    const inset = 5;
    const part = { x: Math.round(x) + inset, y: Math.round(y) + inset, width: Math.round(width) - 2 * inset, height: Math.round(height) - 2 * inset };
    return await this.mainProcess.application.evaluate(async ({ webContents }, [place, scheme]) => {
      const tools = webContents.getAllWebContents().find(t => t.getURL().startsWith(scheme));
      const bitmap = (await tools?.capturePage(place))?.toBitmap() ?? Buffer.alloc(0);
      const pixels = Array.from({ length: bitmap.length / 4 }, (_, index) => [...bitmap.subarray(index * 4, index * 4 + 3)]);
      const counts = new Map<string, number>();
      for (const pixel of pixels)
        counts.set(pixel.join(), (counts.get(pixel.join()) ?? 0) + 1);
      const [fill = ""] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [];
      const channels = fill.split(",").map(Number);
      return { fill, contrast: Math.max(0, ...pixels.flatMap(t => t.map((channel, index) => Math.abs(channel - (channels[index] ?? 0))))) };
    }, [part, DeveloperToolsFixture.SCHEME] as const);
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

  public pressLinksAsync(addresses: readonly string[]): Promise<boolean> {
    return this.mainProcess.application.evaluate(({ webContents }, urls) => {
      const engineListeners = 1;
      const pages = webContents.getAllWebContents().filter(t => t.getType() === "webview" && t.listenerCount("devtools-open-url") > engineListeners);
      return pages.length === 1 && urls.every(t => pages[0]?.emit("devtools-open-url", {}, t) === true);
    }, addresses);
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

  public async holdPicturesAsync(): Promise<void> {
    await this.mainProcess.application.evaluate(({ webContents }, scheme) => {
      const tools = webContents.getAllWebContents().find(t => t.getURL().startsWith(scheme));
      if (tools === undefined)
        return;
      const take = tools.capturePage.bind(tools);
      const held = Promise.withResolvers<void>();
      Reflect.set(globalThis, "releasePictures", held.resolve);
      tools.capturePage = async () => {
        Reflect.set(globalThis, "isPictureHeld", true);
        await held.promise;
        return take();
      };
    }, DeveloperToolsFixture.SCHEME);
  }

  public isPictureHeldAsync(): Promise<boolean> {
    return this.mainProcess.application.evaluate(() => Reflect.get(globalThis, "isPictureHeld") === true);
  }

  public releasePicturesAsync(): Promise<void> {
    return this.mainProcess.application.evaluate(() => {
      const release: () => void = Reflect.get(globalThis, "releasePictures");
      release();
    });
  }

  public growWindowAsync(across: number, down: number): Promise<readonly number[]> {
    return this.mainProcess.application.evaluate(({ BrowserWindow }, [right, bottom]) => {
      const [window] = BrowserWindow.getAllWindows();
      const [width = 0, height = 0] = window?.getContentSize() ?? [];
      window?.setContentSize(width + right, height + bottom);
      return [width + right, height + bottom];
    }, [across, down] as const);
  }

  public readWindowAsync(): Promise<readonly number[]> {
    return this.mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getContentSize() ?? []);
  }

  public async readShownPointsAsync(): Promise<number> {
    const [width = 0, height = 0] = await this.readWindowAsync();
    const box = await this.readBoxAsync();
    if (Object.isNull(box))
      return 0;
    const across = Math.min(box.x + box.width, width) - Math.max(box.x, 0);
    const down = Math.min(box.y + box.height, height) - Math.max(box.y, 0);
    return Math.max(across, 0) * Math.max(down, 0);
  }

  public static readGap(pixels: number, points: number, scale: number): number {
    return Math.floor(Math.abs(pixels - points * scale));
  }

  public async readPictureGapsAsync(): Promise<readonly number[]> {
    const scale = await this.mainProcess.application.evaluate(({ BrowserWindow, screen }) => {
      const [window] = BrowserWindow.getAllWindows();
      return window === undefined ? 0 : screen.getDisplayMatching(window.getBounds()).scaleFactor;
    });
    const read = await this.mainProcess.window.evaluate(() => {
      const place = document.querySelector(".nol-web-view-tools > :last-child");
      const picture = place?.querySelector("img");
      if (place === null || !(picture instanceof HTMLImageElement) || picture.hidden)
        return null;
      const outer = place.getBoundingClientRect();
      const inner = picture.getBoundingClientRect();
      const edges = [
        inner.left - Math.ceil(outer.left), inner.top - Math.ceil(outer.top), Math.floor(outer.right) - inner.right, Math.floor(outer.bottom) - inner.bottom
      ].map(t => Math.abs(Math.round(t)));
      return { edges, width: inner.width, height: inner.height, across: picture.naturalWidth, down: picture.naturalHeight };
    });
    return Object.isNull(read) ? []
      : [...read.edges, DeveloperToolsFixture.readGap(read.across, read.width, scale), DeveloperToolsFixture.readGap(read.down, read.height, scale)];
  }

  public async readLayoutAsync(): Promise<readonly number[]> {
    let layout: readonly number[] = [];
    await expect.poll(async () => {
      layout = await this.sampleLayoutAsync();
      return layout.length;
    }, "the Elements, Console and Sources tabs are all there").toBe(5);
    return layout;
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

  private async sampleLayoutAsync(): Promise<readonly number[]> {
    const left = (await this.readBoxAsync())?.x ?? 0;
    const [width, height, ...tabs] = await this.findAsync(`[document.documentElement.clientWidth, document.documentElement.clientHeight,
      ...["tab-elements", "tab-console", "tab-sources"].flatMap(t => all(document).find(u => u.id === t)?.getBoundingClientRect().left ?? [])]`) as readonly number[];
    return [width ?? 0, height ?? 0, ...tabs.map(t => Math.round(t + left))];
  }

  private async readPlaceAsync(label: string): Promise<IToolsPlace> {
    const read = await this.findAsync(`${DeveloperToolsFixture.formatButton(label)}?.getBoundingClientRect().toJSON() ?? null`);
    const place = JsonReader.fromValue(read);
    return { x: place.readNumber("x"), y: place.readNumber("y"), width: place.readNumber("width"), height: place.readNumber("height") };
  }

  private static formatButton(label: string): string {
    return `all(document).find(t => t.localName === "button" && (t.getAttribute("aria-label") ?? t.title).startsWith(${JSON.stringify(label)}))`;
  }

  private findAsync(expression: string): Promise<unknown> {
    return this.readAsync(`(() => { ${DeveloperToolsFixture.ELEMENTS} return ${expression}; })()`);
  }
}
