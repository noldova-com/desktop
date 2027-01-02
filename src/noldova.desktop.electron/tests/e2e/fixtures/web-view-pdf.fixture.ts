/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, readdir, readFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { expect } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PdfDocument } from "./pdf-document.ts";
import { WebViewPrintFixture } from "./web-view-print.fixture.ts";

export class WebViewPdfFixture {
  public static readonly VIEWER: string = "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai";
  private static readonly PAGE: string = "/plain";
  private static readonly DOWNLOADS: string = "saved";
  private static readonly WIDTH: string = "700px";
  private static readonly HEIGHT: string = "400px";
  private static readonly FIND: string = `const find = (root, isWanted) => [...root.querySelectorAll("*")].reduce((found, t) => found ?? (isWanted(t) ? t : t.shadowRoot ? find(t.shadowRoot, isWanted) : null), null);
    const toolbar = find(document, t => t.localName === "viewer-toolbar");`;

  private readonly mainProcess: MainProcessFixture;
  private readonly pages: WebViewPrintFixture;

  private constructor(mainProcess: MainProcessFixture, pages: WebViewPrintFixture) {
    this.mainProcess = mainProcess;
    this.pages = pages;
  }

  public static async openSavingAsync(mainProcess: MainProcessFixture): Promise<WebViewPdfFixture> {
    const folder = path.join(mainProcess.root, WebViewPdfFixture.DOWNLOADS);
    await mkdir(folder);
    await mainProcess.application.evaluate(({ app }, place) => app.setPath("downloads", place), folder);
    return await WebViewPdfFixture.openAsync(mainProcess, "Open the saving page");
  }

  public static async openAsync(mainProcess: MainProcessFixture, command?: string): Promise<WebViewPdfFixture> {
    const documents = new WebViewPdfFixture(mainProcess, await WebViewPrintFixture.openAsync(mainProcess, command));
    await documents.openPageAsync();
    await documents.showToolbarAsync();
    return documents;
  }

  public static readOpenAsync(mainProcess: MainProcessFixture): Promise<readonly unknown[]> {
    return mainProcess.application.evaluate(async ({ webContents }, viewer) => {
      const frames = webContents.getAllWebContents().filter(t => t.getType() === "webview").flatMap(t => t.mainFrame.framesInSubtree);
      return await Promise.all(frames.filter(t => t.origin === viewer).map(t => t.executeJavaScript("document.querySelector(\"pdf-viewer\")?.documentDimensions?.pageDimensions.length ?? 0")));
    }, WebViewPdfFixture.VIEWER);
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await this.pages[Symbol.asyncDispose]();
  }

  public openPageAsync(): Promise<void> {
    return this.pages.loadAsync(WebViewPdfFixture.PAGE);
  }

  public openDocumentAsync(place: string = PdfDocument.PATH): Promise<void> {
    return this.pages.loadAsync(place);
  }

  public async pressPageAsync(isForNewTab: boolean = false): Promise<void> {
    await this.mainProcess.window.locator("webview").first().click(isForNewTab ? { modifiers: ["ControlOrMeta"] } : {});
  }

  public async movePointerAsync(x: number, y: number): Promise<void> {
    await this.mainProcess.window.locator("webview").first().hover({ position: { x, y } });
    await this.pages.readAsync("new Promise(resolve => requestAnimationFrame(resolve)).then(() => true)");
  }

  public async typeAsync(text: string): Promise<void> {
    await this.mainProcess.window.keyboard.type(text);
  }

  public async readSavedAsync(): Promise<ReadonlyMap<string, string>> {
    const folder = path.join(this.mainProcess.root, WebViewPdfFixture.DOWNLOADS);
    const names = (await readdir(folder)).filter(t => t.endsWith(".pdf")).sort();
    return new Map(await Promise.all(names.map(async t => [t, await readFile(path.join(folder, t), "latin1")] as const)));
  }

  public countPartsAsync(): Promise<readonly unknown[]> {
    return this.askViewersAsync("document.querySelectorAll(\"*\").length");
  }

  public readDetailsAsync(kind: string): Promise<readonly string[]> {
    return this.pages.readDetailsAsync(kind);
  }

  public acceptMissingRule(): readonly string[] {
    return this.pages.acceptMissingRule();
  }

  public async goBackAsync(): Promise<void> {
    await this.pages.readAsync("void history.back()");
  }

  public async addFrameAsync(tag: "iframe" | "embed"): Promise<void> {
    await this.pages.readAsync(`{
      const frame = document.createElement(${JSON.stringify(tag)});
      frame.src = ${JSON.stringify(PdfDocument.PATH)};
      frame.style = "position:absolute;left:0;top:0;width:400px;height:300px;border:0";
      document.body.replaceChildren(frame);
    }`);
  }

  public askForViewerAsync(place: string): Promise<unknown> {
    return this.pages.readAsync(`(async () => {
      const address = ${JSON.stringify(`${WebViewPdfFixture.VIEWER}/index.html`)};
      const place = ${place};
      for (const tag of ["iframe", "embed"]) {
        const frame = place.ownerDocument.createElement(tag);
        frame.src = address;
        place.append(frame);
      }
      return await fetch(address).then(() => "read", error => error.name);
    })()`);
  }

  public readPagesAsync(): Promise<readonly unknown[]> {
    return this.askViewersAsync("toolbar?.docLength ?? 0");
  }

  public countLoadedPagesAsync(): Promise<readonly unknown[]> {
    return this.askViewersAsync("document.querySelector(\"pdf-viewer\")?.documentDimensions?.pageDimensions.length ?? 0");
  }

  public async readPageAsync(): Promise<number> {
    return Number((await this.askViewersAsync("toolbar.pageNo"))[0]);
  }

  public async readZoomAsync(): Promise<number> {
    return Number((await this.askViewersAsync("toolbar.viewportZoom"))[0]);
  }

  public async pressButtonAsync(id: string, checkAsync: () => Promise<void>): Promise<void> {
    await expect(async () => {
      const [x = 0, y = 0] = await this.findButtonAsync(id);
      expect(x).toBeGreaterThan(0);
      await this.mainProcess.window.locator("webview").first().click({ position: { x, y } });
      await checkAsync();
    }).toPass({ timeout: 20_000 });
  }

  public async scrollAsync(distance: number): Promise<void> {
    await this.mainProcess.window.locator("webview").first().hover();
    await this.mainProcess.window.mouse.wheel(0, distance);
  }

  public countMatchesAsync(text: string): Promise<number> {
    return this.mainProcess.application.evaluate(async ({ webContents }, wanted) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      if (guest === undefined)
        return -1;
      const found = new Promise<number>(resolve => {
        guest.on("found-in-page", (_event, result) => {
          if (result.finalUpdate)
            resolve(result.matches);
        });
      });
      guest.findInPage(wanted);
      return await found;
    }, text);
  }

  public async copyAllAsync(): Promise<string> {
    await this.mainProcess.window.locator("webview").first().click();
    return await this.mainProcess.application.evaluate(({ clipboard, webContents }) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      guest?.selectAll();
      guest?.copy();
      return clipboard.readText();
    });
  }

  public readFieldFocusAsync(): Promise<readonly unknown[]> {
    return this.askViewersAsync("document.querySelector(\"pdf-viewer\").formFieldFocus_");
  }

  public async leaveAsync(): Promise<void> {
    await this.mainProcess.window.locator("webview").first().evaluate(view => {
      if (view instanceof HTMLElement)
        view.blur();
    });
  }

  public takeAsync(): Promise<boolean> {
    return this.pages.succeedsAsync("pages.control", { view: 0, isControlled: true });
  }

  public controlAsync(isControlled: boolean): Promise<void> {
    return this.pages.controlAsync(isControlled);
  }

  public readRefusedRequestsAsync(): Promise<readonly string[]> {
    return this.pages.readRefusedRequestsAsync();
  }

  public isHiddenAsync(): Promise<boolean> {
    return this.pages.isPdfHiddenAsync();
  }

  public get origin(): string {
    return this.pages.origin;
  }

  public async openInPopUpAsync(): Promise<void> {
    await this.pages.readAsync(`document.addEventListener("click", () => open(${JSON.stringify(PdfDocument.PATH)}, "document", "width=500,height=400"), { once: true }); true`);
    await this.pages.pressAsync(50, 20);
  }

  public readPopUpPagesAsync(): Promise<unknown> {
    return this.mainProcess.application.evaluate(async ({ BrowserWindow }, [viewer, script]) => {
      const frames = BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null)?.webContents.mainFrame.framesInSubtree.filter(Boolean) ?? [];
      return await Promise.all(frames.filter(t => t.origin === viewer).map(t => t.executeJavaScript(script)));
    }, [WebViewPdfFixture.VIEWER, WebViewPdfFixture.ask("toolbar?.docLength ?? 0")] as const);
  }

  public async closePopUpAsync(): Promise<number> {
    await this.mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null)?.close());
    await expect.poll(() => this.mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some(t => t.getParentWindow() !== null))).toBe(false);
    return this.mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/u).length;
  }

  private async showToolbarAsync(): Promise<void> {
    await this.mainProcess.window.locator("[data-fixture-content=pages-content]").evaluate((place, [width, height]) => {
      place.style.setProperty("width", width);
      place.style.setProperty("height", height);
    }, [WebViewPdfFixture.WIDTH, WebViewPdfFixture.HEIGHT] as const);
    await expect.poll(() => this.pages.readAsync("[`${innerWidth}px`, `${innerHeight}px`]")).toEqual([WebViewPdfFixture.WIDTH, WebViewPdfFixture.HEIGHT]);
  }

  private async findButtonAsync(id: string): Promise<readonly number[]> {
    const [place] = await this.askViewersAsync(`(({ x, y, width, height }) => [Math.round(x + width / 2), Math.round(y + height / 2)].join(","))(find(document, t => ["cr-icon-button", "button"].includes(t.localName) && [t.id, t.getAttribute("iron-icon")].includes(${JSON.stringify(id)})).getBoundingClientRect())`);
    return String(place).split(",").map(Number);
  }

  private askViewersAsync(script: string): Promise<readonly unknown[]> {
    return this.mainProcess.application.evaluate(async ({ webContents }, [viewer, code]) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      return await Promise.all((guest?.mainFrame.framesInSubtree.filter(Boolean) ?? []).filter(t => t.origin === viewer).map(t => t.executeJavaScript(code)));
    }, [WebViewPdfFixture.VIEWER, WebViewPdfFixture.ask(script)] as const);
  }

  private static ask(script: string): string {
    return `(() => { ${WebViewPdfFixture.FIND} return ${script}; })()`;
  }
}
