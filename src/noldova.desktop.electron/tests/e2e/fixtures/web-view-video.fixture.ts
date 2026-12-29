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
import type { SystemMouse } from "./system-mouse.ts";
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

  private static readonly FIND_BUTTON: string = `[document, ...[...document.querySelectorAll("*")].flatMap(t => t.shadowRoot ?? [])]
      .map(t => t.querySelector("[popover]")).find(t => t !== null)`;
  private static readonly BUTTON: string = `(() => {
      const button = ${WebViewVideoFixture.FIND_BUTTON};
      const box = button?.getBoundingClientRect();
      return box ? [box.left, box.top, box.height, box.width > box.height ? "words" : "icon"].join(" ") : null;
    })()`;
  private static readonly SETTLED: number = 300;
  private static readonly RESTING: number = 3_000;

  private readonly mainProcess: MainProcessFixture;
  private readonly pages: WebViewPrintFixture;
  private readonly heard: JSHandle<string[]>;
  private readonly turns: JSHandle<boolean[]>;
  private step: number = 0;
  private isFilling: boolean = false;

  private constructor(mainProcess: MainProcessFixture, pages: WebViewPrintFixture, heard: JSHandle<string[]>, turns: JSHandle<boolean[]>) {
    this.mainProcess = mainProcess;
    this.pages = pages;
    this.heard = heard;
    this.turns = turns;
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
    const turns = await mainProcess.application.evaluateHandle(({ BrowserWindow }) => {
      const kept: boolean[] = [];
      const [window] = BrowserWindow.getAllWindows();
      window?.on("enter-full-screen", () => kept.push(true));
      window?.on("leave-full-screen", () => kept.push(false));
      return kept;
    });
    await pages.loadAsync("/plain");
    return new WebViewVideoFixture(mainProcess, pages, heard, turns);
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await this.heard.dispose();
    await this.turns.dispose();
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
      globalThis.addEventListener("pointermove", () => globalThis.movedAt = performance.now(), true);
      globalThis.addEventListener("pointermove", event => globalThis.movedTo = [event.screenX, event.screenY], true);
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
    if (this.isFilling) {
      await this.sendToPageAsync(x, y, "mouseMove");
      return;
    }
    const box = await this.mainProcess.window.locator("webview").first().boundingBox();
    await this.mainProcess.window.mouse.move((box?.x ?? 0) + x, (box?.y ?? 0) + y);
  }

  public async expectButtonAsync(expected: string | null, frame: string | null = null): Promise<void> {
    await expect.poll(() => this.readButtonAsync(frame)).toBe(expected);
  }

  public async expectButtonAtAsync(x: number, y: number, expected: string, frame: string | null = null): Promise<void> {
    await expect.poll(async () => {
      await this.nudgeAsync(x, y);
      return await this.readButtonAsync(frame);
    }).toBe(expected);
  }

  public async pressButtonAsync(x: number, y: number, expected: string, frame: string | null = null): Promise<void> {
    await expect.poll(async () => {
      if (await this.isOutAsync(frame))
        return true;
      await this.nudgeAsync(x, y);
      if (await this.readButtonAsync(frame) !== expected)
        return false;
      await this.runAsync("globalThis.pressed = 0;", frame);
      await this.pressMouseAsync(x, y);
      return await this.isOutAsync(frame);
    }).toBe(true);
  }

  public async expectNoButtonAtAsync(x: number, y: number): Promise<void> {
    await this.runAsync(`
      const find = () => ${WebViewVideoFixture.FIND_BUTTON} !== undefined;
      globalThis.isButtonSeen = find();
      globalThis.movedAt = Infinity;
      new MutationObserver(() => globalThis.isButtonSeen ||= find()).observe(document, { childList: true, subtree: true });
      addEventListener("pointermove", () => globalThis.movedAt = performance.now(), { once: true, capture: true });`);
    await this.pointAsync(x, y);
    await expect.poll(() => this.pages.readAsync(`performance.now() - globalThis.movedAt > ${WebViewVideoFixture.SETTLED}`)).toBe(true);
    expect(await this.pages.readAsync("globalThis.isButtonSeen")).toBe(false);
  }

  public async expectButtonAfterAsync(change: string, expected: string | null): Promise<void> {
    expect(await this.pages.readAsync(`(async () => { ${change}; return ${WebViewVideoFixture.BUTTON}; })()`)).toBe(expected);
  }

  public async openByPressAsync(): Promise<void> {
    await this.runAsync(`
      globalThis.isEntered = false;
      addEventListener("click", async () => { await globalThis.enter(); globalThis.isEntered = true; }, { once: true });`);
    await this.pages.pressAsync(20, 20);
    await expect.poll(() => this.pages.readAsync("globalThis.isEntered")).toBe(true);
    this.isFilling = await this.pages.readAsync("document.fullscreenElement !== null") === true;
    if (this.isFilling)
      await this.expectWindowFullAsync(true);
  }

  public async openByRestingMouseAsync(mouse: SystemMouse): Promise<void> {
    await this.pressAsync();
    this.step = 1 - this.step;
    const box = await this.mainProcess.window.locator("webview").first().boundingBox();
    await mouse.moveAsync({ x: (box?.x ?? 0) + 60 + this.step * 4, y: (box?.y ?? 0) + 150 });
    await expect.poll(() => this.readButtonAsync(null), { timeout: WebViewVideoFixture.RESTING }).not.toBeNull();
    await this.mainProcess.application.evaluate(async ({ webContents }) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      await guest?.executeJavaScript("globalThis.enter().then(() => true)", true);
    });
    await this.expectWindowFullAsync(true);
    this.isFilling = true;
    const isInside = `document.fullscreenElement !== null && ${WebViewVideoFixture.FIND_BUTTON}?.parentNode === document.fullscreenElement`;
    await expect.poll(() => this.pages.readAsync(isInside), { timeout: WebViewVideoFixture.RESTING }).toBe(true);
  }

  public readButtonAroundLeaveAsync(by: number): Promise<unknown> {
    return this.pages.readAsync(`(() => {
      const before = ${WebViewVideoFixture.BUTTON};
      document.body.dispatchEvent(new PointerEvent("pointerout", { bubbles: true, screenX: globalThis.movedTo[0] + ${by}, screenY: globalThis.movedTo[1] }));
      return [before, ${WebViewVideoFixture.BUTTON}];
    })()`);
  }

  public async pressEscapeAsync(): Promise<void> {
    await this.mainProcess.application.evaluate(({ webContents }) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      for (const type of ["keyDown", "keyUp"] as const)
        guest?.sendInputEvent({ type, keyCode: "Escape" });
    });
    await expect.poll(() => this.pages.readAsync("document.fullscreenElement === null")).toBe(true);
  }

  public async leaveFullScreenAsync(): Promise<void> {
    await this.pages.readAsync("document.fullscreenElement === null || document.exitFullscreen().then(() => true)");
    await expect.poll(() => this.pages.readAsync("document.fullscreenElement === null")).toBe(true);
    await this.expectWindowFullAsync(false);
    await expect.poll(() => this.pages.readAsync("innerWidth < screen.width")).toBe(true);
    this.isFilling = false;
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

  private async expectWindowFullAsync(isFull: boolean): Promise<void> {
    await expect.poll(async () => (await this.turns.jsonValue()).at(-1) ?? false, { timeout: 15_000 }).toBe(isFull);
  }

  private async pressMouseAsync(x: number, y: number): Promise<void> {
    if (this.isFilling) {
      await this.sendToPageAsync(x + this.step, y, "mouseDown", "mouseUp");
      return;
    }
    await this.mainProcess.window.mouse.down();
    await this.mainProcess.window.mouse.up();
  }

  private async sendToPageAsync(x: number, y: number, ...types: readonly ("mouseMove" | "mouseDown" | "mouseUp")[]): Promise<void> {
    await this.mainProcess.application.evaluate(({ BrowserWindow, webContents }, [left, top, names]) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      const bounds = guest?.hostWebContents ? BrowserWindow.fromWebContents(guest.hostWebContents)?.getContentBounds() : undefined;
      if (bounds === undefined)
        return;
      const at = { x: left, y: top, globalX: bounds.x + left, globalY: bounds.y + top };
      for (const type of names)
        guest?.sendInputEvent({ type, ...at, button: "left", clickCount: type === "mouseMove" ? 0 : 1 });
    }, [x, y, types] as const);
  }

  private async nudgeAsync(x: number, y: number): Promise<void> {
    this.step = 1 - this.step;
    await this.pointAsync(x + this.step, y);
  }

  private readButtonAsync(frame: string | null): Promise<unknown> {
    return this.pages.readAsync(WebViewVideoFixture.BUTTON, frame);
  }

  private isOutAsync(frame: string | null): Promise<unknown> {
    return this.pages.readAsync("document.pictureInPictureElement !== null", frame);
  }
}
