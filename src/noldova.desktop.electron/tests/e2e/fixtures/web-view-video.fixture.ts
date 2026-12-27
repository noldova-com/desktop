/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JSHandle, expect } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";
import { WebViewPrintFixture } from "./web-view-print.fixture.ts";

export class WebViewVideoFixture {
  private static readonly WORLD: number = 990;
  private static readonly VIDEO: string = `(async () => {
      const canvas = document.createElement("canvas");
      const paint = canvas.getContext("2d");
      setInterval(() => paint.fillRect(0, 0, 300, 150), 50);
      const video = globalThis.video = document.createElement("video");
      video.muted = true;
      video.srcObject = canvas.captureStream();
      await video.play();
    })()`;

  private readonly mainProcess: MainProcessFixture;
  private readonly pages: WebViewPrintFixture;
  private readonly heard: JSHandle<string[]>;

  private constructor(mainProcess: MainProcessFixture, pages: WebViewPrintFixture, heard: JSHandle<string[]>) {
    this.mainProcess = mainProcess;
    this.pages = pages;
    this.heard = heard;
  }

  public static moveNewOutAsync(mainProcess: MainProcessFixture): Promise<unknown> {
    return mainProcess.application.evaluate(async ({ webContents }, script) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      return await guest?.executeJavaScript(script, true) as unknown;
    }, `${WebViewVideoFixture.VIDEO}.then(() => { document.body.append(video); return video.requestPictureInPicture(); }).then(() => "moved", error => error.name)`);
  }

  public static async openAsync(mainProcess: MainProcessFixture): Promise<WebViewVideoFixture> {
    await mainProcess.stopTracingAsync();
    await mainProcess.restartAsync();
    const pages = await WebViewPrintFixture.openAsync(mainProcess);
    const heard = await mainProcess.window.evaluateHandle(() => {
      const kept: string[] = [];
      globalThis.desktop?.onWebViewEvent(event => {
        if (Reflect.get(Object(event), "kind") === "PictureInPicture")
          kept.push(JSON.stringify(Reflect.get(Object(event), "details")));
      });
      return kept;
    });
    await pages.loadAsync("/plain");
    return new WebViewVideoFixture(mainProcess, pages, heard);
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await this.heard.dispose();
    await this.pages[Symbol.asyncDispose]();
  }

  public async playAsync(place: string, frame: string | null = null, view: number = 0): Promise<void> {
    await this.pages.readAsync(`${WebViewVideoFixture.VIDEO}.then(() => { ${place}; return true; })`, frame, view);
  }

  public addFrameAsync(): Promise<string> {
    return this.pages.addOtherFrameAsync();
  }

  public controlAsync(isControlled: boolean): Promise<void> {
    return this.pages.controlAsync(isControlled);
  }

  public async showAsync(path: string, isOtherSite: boolean = false): Promise<void> {
    await this.pages.loadAsync(path, "complete", isOtherSite ? this.pages.otherOrigin : this.pages.origin);
  }

  public async showInOtherViewAsync(path: string): Promise<void> {
    await this.pages.navigateAsync(1, path);
    await expect(this.mainProcess.window.locator("[data-fixture-content=pages-view-1]")).toHaveText("Empty");
    await this.mainProcess.window.evaluate(() => document.querySelectorAll<HTMLElement>("webview")[1]?.style.setProperty("visibility", "visible", "important"));
    await expect.poll(() => this.pages.readAsync("`${location.pathname} ${document.readyState}`", null, 1)).toBe(`${path} complete`);
  }

  public async leaveFrameAsync(frame: string, path: string): Promise<void> {
    const next = `${this.pages.otherOrigin}${path}`;
    await this.pages.readAsync(`void (location.href = ${JSON.stringify(next)})`, frame);
    await expect.poll(() => this.pages.readAsync("document.readyState", next)).toBe("complete");
  }

  public async pressAsync(): Promise<void> {
    await this.pages.pressAsync(20, 20);
  }

  public async forbidForAMomentAsync(): Promise<void> {
    await this.pages.readAsync("video.disablePictureInPicture = true; video.disablePictureInPicture = false;");
  }

  public async expectNoneOutAsync(): Promise<void> {
    await expect.poll(() => this.pages.readAsync("document.pictureInPictureElement === null")).toBe(true);
  }

  public moveOutUnseenAsync(): Promise<unknown> {
    return this.mainProcess.application.evaluate(async ({ webContents }, script) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      if (guest === undefined)
        return null;
      const sendAsync = async (method: string, params: object): Promise<unknown> => await guest.debugger.sendCommand(method, params) as unknown;
      const read = (value: unknown, ...path: readonly string[]): unknown => path.reduce<unknown>((t, name) => Reflect.get(Object(t), name), value);
      const find = (node: unknown): unknown => read(node, "nodeName") === "VIDEO" ? read(node, "backendNodeId")
        : [read(node, "children"), read(node, "shadowRoots")].flatMap(t => Array.isArray(t) ? t.map(find) : []).find(t => t !== undefined);
      const frameId = read(await sendAsync("Page.getFrameTree", {}), "frameTree", "frame", "id");
      const executionContextId = read(await sendAsync("Page.createIsolatedWorld", { frameId, worldName: "trial" }), "executionContextId");
      const backendNodeId = find(read(await sendAsync("DOM.getDocument", { depth: -1, pierce: true }), "root"));
      const objectId = read(await sendAsync("DOM.resolveNode", { backendNodeId, executionContextId }), "object", "objectId");
      return read(await sendAsync("Runtime.callFunctionOn", { objectId, functionDeclaration: script, awaitPromise: true, returnByValue: true, userGesture: true }), "result", "value");
    }, "function () { return this.requestPictureInPicture().then(() => \"moved\", error => error.name); }");
  }

  public moveOutAsync(frame: string | null = null, view: number = 0): Promise<unknown> {
    return this.mainProcess.application.evaluate(async ({ webContents }, [address, index]) => {
      const guest = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[index];
      const page = guest?.mainFrame.framesInSubtree.find(t => address === null ? t.parent === null : t.url === address);
      return await page?.executeJavaScript("video.requestPictureInPicture().then(() => \"moved\", error => error.name)", true) as unknown;
    }, [frame, view] as const);
  }

  public async makeUpMovesAsync(target: string, ...names: readonly string[]): Promise<void> {
    await this.pages.readAsync(`${JSON.stringify(names)}.forEach(t => ${target}.dispatchEvent(new Event(t, { bubbles: true })))`);
  }

  public async writeAnewAsync(next: string = ""): Promise<void> {
    await this.mainProcess.application.evaluate(async ({ webContents }, script) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      for (const expression of ["document.open(); document.write(\"<p>New</p>\"); document.close();" + script, "1", "1"])
        await guest?.debugger.sendCommand("Runtime.evaluate", { expression });
    }, next);
  }

  public leaveByPageAsync(): Promise<unknown> {
    return this.pages.readAsync("document.exitPictureInPicture().then(() => true)");
  }

  public leaveFromOutsideAsync(): Promise<unknown> {
    return this.mainProcess.application.evaluate(async ({ webContents }, world) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      return await guest?.executeJavaScriptInIsolatedWorld(world, [{ code: "document.exitPictureInPicture().then(() => true)" }]) as unknown;
    }, WebViewVideoFixture.WORLD);
  }

  public async expectHeardInAnyOrderAsync(...changes: readonly (readonly [boolean, boolean])[]): Promise<void> {
    await expect.poll(async () => (await this.heard.jsonValue()).toSorted()).toEqual(changes.map(([isOpen, isAskedBack]) => JSON.stringify({ isOpen, isAskedBack })).toSorted());
    await this.heard.evaluate(kept => kept.splice(0));
  }

  public async expectHeardAsync(...changes: readonly (readonly [boolean, boolean])[]): Promise<void> {
    await expect.poll(() => this.heard.jsonValue()).toEqual(changes.map(([isOpen, isAskedBack]) => JSON.stringify({ isOpen, isAskedBack })));
    await this.heard.evaluate(kept => kept.splice(0));
  }
}
