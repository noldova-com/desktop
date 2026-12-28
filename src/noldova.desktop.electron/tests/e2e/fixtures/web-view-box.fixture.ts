/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JSHandle, type Locator, expect } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";
import { WebViewMenuFixture } from "./web-view-menu.fixture.ts";

export class WebViewBoxFixture {
  private readonly mainProcess: MainProcessFixture;
  private readonly answers: JSHandle<unknown[]>;
  private readonly loads: JSHandle<string[]>;
  private readonly view: string;
  public readonly menus: WebViewMenuFixture;
  public readonly box: Locator;

  private constructor(mainProcess: MainProcessFixture, menus: WebViewMenuFixture, answers: JSHandle<unknown[]>, loads: JSHandle<string[]>, view: string) {
    this.mainProcess = mainProcess;
    this.menus = menus;
    this.answers = answers;
    this.loads = loads;
    this.view = view;
    this.box = mainProcess.window.locator(".nol-page-box-cover");
  }

  public get site(): string {
    return new URL(this.menus.origin).host;
  }

  public static async openAsync(mainProcess: MainProcessFixture): Promise<WebViewBoxFixture> {
    mainProcess.application.context().on("dialog", () => undefined);
    const menus = await WebViewMenuFixture.openAsync(mainProcess);
    const answers = await mainProcess.application.evaluateHandle((): unknown[] => []);
    const loads = await mainProcess.application.evaluateHandle(({ webContents }) => {
      const kept: string[] = [];
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      guest?.on("did-navigate", (_event, url) => {
        kept.push(new URL(url).pathname);
      });
      guest?.on("will-prevent-unload", () => {
        kept.push("stays");
      });
      return kept;
    });
    const view = await mainProcess.window.locator("[data-fixture-content=pages-view-0]").getAttribute("data-view");
    return new WebViewBoxFixture(mainProcess, menus, answers, loads, view ?? String.empty);
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await this.menus[Symbol.asyncDispose]();
  }

  public async startAsync(script: string, frame: string | null = null): Promise<void> {
    await this.mainProcess.application.evaluate(({ webContents }, [kept, code, address]) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      const place = address === null ? guest?.mainFrame : guest?.mainFrame.framesInSubtree.filter(Boolean).find(t => t.url === address);
      place?.executeJavaScript(code).then(t => kept.push(t), () => undefined);
    }, [this.answers, script, frame] as const);
  }

  public readAnswersAsync(): Promise<unknown[]> {
    return this.answers.evaluate(kept => kept.splice(0));
  }

  public readLoadsAsync(): Promise<readonly string[]> {
    return this.loads.jsonValue();
  }

  public async expectAnswerAsync(answer: unknown): Promise<void> {
    await expect.poll(() => this.answers.jsonValue()).toEqual([answer]);
    await this.readAnswersAsync();
  }

  public async expectBoxAsync(title: string, text: string): Promise<void> {
    await expect(this.box.getByRole("heading")).toHaveText(title);
    await expect(this.box.locator(".nol-page-box-text")).toHaveText(text);
  }

  public async pressAsync(name: "OK" | "Cancel" | "Send again"): Promise<void> {
    const button = this.box.getByRole("button", { name, exact: true });
    await expect(async () => {
      if (await button.count() > 0)
        await button.click({ timeout: 1000 });
      expect(await this.box.count()).toBe(0);
    }).toPass({ timeout: 10_000 });
  }

  public async pressKeyAsync(key: string): Promise<void> {
    await expect(async () => {
      if (await this.box.count() > 0)
        await this.mainProcess.window.keyboard.press(key);
      expect(await this.box.count()).toBe(0);
    }).toPass({ timeout: 10_000 });
  }

  public async reloadAsync(): Promise<void> {
    await this.actAsync("Reload");
  }

  public async actAsync(action: "Reload" | "Back" | "Forward"): Promise<void> {
    await PageBridgeFixture.evaluateAsync(this.mainProcess.window, (t, [id, name]) => t.actOnWebView("pages", id, name), [this.view, action] as const);
  }

  public async reloadOnceItsLoadFailsAsync(path: string): Promise<void> {
    await PageBridgeFixture.evaluateAsync(this.mainProcess.window, (t, [id, address]) => {
      const stop = t.onWebViewEvent(event => {
        const details: unknown = Reflect.get(Object(event), "details");
        if (Reflect.get(Object(event), "view") !== id || Reflect.get(Object(event), "kind") !== "LoadFailed" || Reflect.get(Object(details), "address") !== address)
          return;
        stop();
        void t.actOnWebView("pages", id, "Reload");
      });
    }, [this.view, `${this.menus.origin}${path}`] as const);
  }

  public async followFrameLinkAsync(address: string): Promise<void> {
    await this.menus.readAsync(`{
      const frame = document.getElementById("other");
      frame.setAttribute("style", "position:absolute;left:0;top:0;width:90px;height:24px;border:0;z-index:1;background:white");
      const link = frame.contentDocument.createElement("a");
      link.href = ${JSON.stringify(address)};
      link.textContent = "Go on";
      link.style = "position:absolute;left:0;top:0;width:90px;height:24px";
      frame.contentDocument.body.replaceChildren(link);
    }`);
    await expect(async () => {
      if (await this.readFrameAddressAsync() !== address)
        await this.menus.clickAsync(20, 10, "left");
      expect(await this.readFrameAddressAsync()).toBe(address);
    }).toPass({ timeout: 10_000 });
  }

  public readFrameAddressAsync(): Promise<unknown> {
    return this.menus.readAsync("document.getElementById(\"other\").contentWindow.location.href");
  }

  public async controlAsync(isControlled: boolean): Promise<void> {
    await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.control", { view: 0, isControlled });
  }

  public async navigateAsync(path: string): Promise<void> {
    await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.navigate", { view: 0, url: `${this.menus.origin}${path}` });
  }

  public readProcessAsync(): Promise<number | null> {
    return this.mainProcess.application.evaluate(({ webContents }) =>
      webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]?.getOSProcessId() ?? null);
  }

  public isLoadingAsync(): Promise<boolean> {
    return this.mainProcess.application.evaluate(({ webContents }) =>
      webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]?.isLoading() === true);
  }

  public countDialogListenersAsync(): Promise<readonly number[]> {
    return this.mainProcess.application.evaluate(({ webContents }) =>
      webContents.getAllWebContents().filter(t => t.getType() === "webview").map(t => Reflect.apply(t.listenerCount, t, ["-run-dialog"])));
  }

  public async holdPopUpBoxesAsync(): Promise<void> {
    await this.mainProcess.application.evaluate(({ dialog }) => {
      const asked: string[] = [];
      globalThis.desktopAskedBoxes = asked;
      dialog.showMessageBox = (_first: unknown, second?: Electron.MessageBoxOptions) => {
        asked.push(`${second?.message ?? ""}: ${second?.detail ?? ""}`);
        return new Promise(resolve => {
          second?.signal?.addEventListener("abort", () => {
            asked.push("ended");
            resolve({ response: 1, checkboxChecked: false });
          });
          if (second?.detail === "Now?")
            resolve({ response: 0, checkboxChecked: false });
        });
      };
    });
  }

  public readPopUpBoxesAsync(): Promise<readonly string[]> {
    return this.mainProcess.application.evaluate(() => globalThis.desktopAskedBoxes ?? []);
  }

  public async openPopUpAsync(): Promise<void> {
    await this.menus.readAsync("void document.addEventListener(\"click\", () => { globalThis.popUp = window.open(\"/empty\", \"sign-in\", \"popup,width=480,height=400\"); }, { once: true })");
    await this.menus.clickAsync(110, 10, "left");
    await expect.poll(() => this.runInPopUpAsync("document.title")).toBe("Empty");
  }

  public async closePopUpAsync(): Promise<void> {
    await expect.poll(() => this.mainProcess.application.evaluate(({ BrowserWindow }) => {
      const popUps = BrowserWindow.getAllWindows().filter(t => t.getParentWindow() !== null);
      for (const popUp of popUps)
        popUp.close();
      return popUps.length;
    })).toBe(0);
  }

  public runInPopUpAsync(script: string): Promise<unknown> {
    return this.mainProcess.application.evaluate(async ({ BrowserWindow }, code) => {
      const found = BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null);
      return await found?.webContents.executeJavaScript(code) as unknown;
    }, script);
  }

  public async startInPopUpAsync(script: string): Promise<void> {
    await this.mainProcess.application.evaluate(({ BrowserWindow }, [kept, code]) => {
      const found = BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null);
      found?.webContents.executeJavaScript(code).then(t => kept.push(t), () => undefined);
    }, [this.answers, script] as const);
  }
}
