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

  private static readonly BUTTON: string = `(() => {
      const button = document.querySelector("html > [popover]");
      const box = button?.getBoundingClientRect();
      return box ? [box.left, box.top, box.height, box.width > box.height ? "words" : "icon"].join(" ") : null;
    })()`;

  private readonly mainProcess: MainProcessFixture;
  private readonly pages: WebViewPrintFixture;
  private readonly heard: JSHandle<string[]>;

  private constructor(mainProcess: MainProcessFixture, pages: WebViewPrintFixture, heard: JSHandle<string[]>) {
    this.mainProcess = mainProcess;
    this.pages = pages;
    this.heard = heard;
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

  public async enlargeAsync(): Promise<void> {
    await this.mainProcess.window.locator("[data-fixture-content=pages-content]").evaluate(t => t.setAttribute("style", "min-height: 24rem"));
    await expect.poll(() => this.pages.readAsync("innerWidth >= 320 && innerHeight >= 240")).toBe(true);
  }

  public async playLargeAsync(around: string = "document.body", frame: string | null = null): Promise<void> {
    await this.pages.readAsync(`{
      document.body.replaceChildren();
      globalThis.pressed = 0;
      for (const name of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"])
        globalThis.addEventListener(name, () => globalThis.pressed += 1, true);
    }`, frame);
    await this.playAsync(`video.style = "position:absolute;left:4px;top:8px;width:308px;height:200px"; ${around}.append(video)`, frame);
  }

  public async growFrameAsync(): Promise<void> {
    await this.pages.readAsync("void (document.querySelector(\"iframe\").style = \"position:absolute;left:0;top:0;width:320px;height:240px;border:0\")");
  }

  public async runAsync(script: string, frame: string | null = null): Promise<void> {
    await this.pages.readAsync(`void (() => { ${script} })()`, frame);
  }

  public countPressesAsync(frame: string | null = null): Promise<unknown> {
    return this.pages.readAsync("globalThis.pressed", frame);
  }

  public async pointAsync(x: number, y: number): Promise<void> {
    const box = await this.mainProcess.window.locator("webview").first().boundingBox();
    await this.mainProcess.window.mouse.move((box?.x ?? 0) + x, (box?.y ?? 0) + y);
  }

  public async clickAsync(): Promise<void> {
    await this.mainProcess.window.mouse.down();
    await this.mainProcess.window.mouse.up();
  }

  public async expectButtonAsync(expected: string | null, frame: string | null = null): Promise<void> {
    await expect.poll(() => this.pages.readAsync(WebViewVideoFixture.BUTTON, frame)).toBe(expected);
  }

  public async expectNoButtonAtAsync(x: number, y: number): Promise<void> {
    const seen = this.pages.readAsync(`new Promise(resolve => {
      let isMoved = false;
      const look = () => {
        if (document.querySelector("html > [popover]"))
          resolve("a button");
        else if (isMoved)
          resolve("none");
        else
          setTimeout(look, 20);
      };
      addEventListener("pointermove", () => setTimeout(() => { isMoved = true; }, 300), { once: true, capture: true });
      look();
    })`);
    await this.pointAsync(x, y);
    expect(await seen).toBe("none");
  }

  public isPressFreshAsync(): Promise<unknown> {
    return this.pages.readAsync("navigator.userActivation.isActive");
  }

  public async readMenuAsync(x: number, y: number): Promise<readonly string[]> {
    return (await this.pages.askAsync(x, y)).readStringArray("actions");
  }

  public actAsync(action: string): Promise<boolean> {
    return this.pages.actAsync(action);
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
