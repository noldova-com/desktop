/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type Locator, expect } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";

export interface ISoundState {
  readonly outcome: unknown;
  readonly isPressed: unknown;
  readonly isHeard: boolean;
}

export class SoundingTabFixture {
  public static readonly STARTED: ISoundState = { outcome: "plays", isPressed: false, isHeard: true };
  public static readonly SILENT: ISoundState = { outcome: "plays", isPressed: false, isHeard: false };
  public static readonly WAITING: ISoundState = { outcome: "NotAllowedError", isPressed: false, isHeard: false };

  private static readonly UNATTACHED: string = "The WebView must be attached to the DOM";

  private readonly mainProcess: MainProcessFixture;
  private readonly content: Locator;

  private constructor(mainProcess: MainProcessFixture, content: Locator) {
    this.mainProcess = mainProcess;
    this.content = content;
  }

  public get choices(): Locator {
    return this.content.locator("[data-fixture-content=pages-permission]");
  }

  public get address(): Locator {
    return this.content.locator("[data-fixture-content=pages-address]");
  }

  private get page(): Locator {
    return this.content.locator("webview").first();
  }

  private get view(): Locator {
    return this.content.locator("[data-fixture-content=pages-view-0]");
  }

  public static async openAsync(mainProcess: MainProcessFixture, number: number, address: string): Promise<SoundingTabFixture> {
    await mainProcess.window.evaluate(detail => dispatchEvent(new CustomEvent("pages-open-sounding", { detail })), address);
    const tab = new SoundingTabFixture(mainProcess, mainProcess.window.locator(`[data-tab-content="document/pages.page/sounding-${number}"]`));
    await tab.waitForViewsAsync();
    return tab;
  }

  public async waitForViewsAsync(): Promise<void> {
    await expect(this.content.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
  }

  public async readViewAsync(): Promise<string> {
    return await this.view.getAttribute("data-view") ?? String.empty;
  }

  public async hideViewAsync(): Promise<void> {
    await this.content.locator("[data-fixture-button=pages-show-second]").click();
    await expect(this.page).toBeHidden();
  }

  public async showViewAsync(): Promise<void> {
    await this.content.locator("[data-fixture-button=pages-show-first]").click();
    await expect(this.page).toBeVisible();
  }

  public async typeAsync(address: string): Promise<void> {
    await this.address.fill(address);
    await this.address.press("Enter");
  }

  public async goAsync(address: string): Promise<void> {
    await PageBridgeFixture.evaluateAsync(this.mainProcess.window, (t, [view, url]) => t.navigateWebView("pages", view, url, false), [await this.readViewAsync(), address] as const);
  }

  public async focusPageAsync(): Promise<void> {
    await this.page.evaluate((t: HTMLElement) => t.focus());
  }

  public async hasKeyboardAsync(): Promise<boolean> {
    return await this.page.evaluate(t => document.activeElement === t) && await this.runAsync("document.hasFocus()") === true;
  }

  public async putUnattachedPageFirstAsync(): Promise<void> {
    await this.page.evaluate(t => t.before(document.createElement("webview")));
  }

  public async removeFirstPageAsync(): Promise<void> {
    await this.page.evaluate(t => t.remove());
  }

  public async readConnectedAsync(): Promise<string | null> {
    const id = await this.readAttachedIdAsync();
    if (Object.isNull(id))
      return null;
    return await this.mainProcess.application.evaluate(({ webContents }, id) => {
      const contents = webContents.fromId(id);
      return contents === undefined || contents.isLoading() ? null : contents.getURL();
    }, id);
  }

  public async showAsync(address: string): Promise<void> {
    await this.typeAsync(address);
    await this.waitAsync(address);
  }

  public async waitAsync(address: string): Promise<void> {
    await expect(this.view).toHaveAttribute("data-address", address);
  }

  public async followAsync(address: string): Promise<void> {
    await this.runAsync(`void setTimeout(() => location.assign(${JSON.stringify(address)}))`);
  }

  public async reloadAsync(): Promise<void> {
    await this.mainProcess.application.evaluate(async ({ webContents }, id) => {
      const contents = webContents.fromId(id);
      if (contents === undefined)
        throw new Error("The page is gone.");
      const loaded = Promise.withResolvers<void>();
      contents.once("did-finish-load", () => loaded.resolve());
      await contents.mainFrame.executeJavaScript("void setTimeout(() => location.reload())");
      await loaded.promise;
    }, await this.readIdAsync());
  }

  public async followInFrameAsync(address: string): Promise<void> {
    await this.runAsync(`{
      const frame = document.createElement("iframe");
      frame.srcdoc = ${JSON.stringify(`<script>setTimeout(() => top.location.assign(${JSON.stringify(address)}))</script>`)};
      document.body.append(frame);
    }`);
  }

  public async leaveAsync(step: number): Promise<void> {
    await this.runAsync(`void setTimeout(() => history.go(${step}))`);
  }

  public async pressAsync(): Promise<void> {
    const before = Number(await this.runAsync("presses"));
    await expect(async () => {
      await this.page.click({ position: { x: 50, y: 20 } });
      expect(await this.runAsync("presses")).toBeGreaterThan(before);
    }).toPass({ timeout: 20_000 });
  }

  public async readAsync(): Promise<ISoundState> {
    return { outcome: await this.runAsync("globalThis.outcome"), isPressed: await this.runAsync("navigator.userActivation.hasBeenActive"), isHeard: await this.isHeardAsync() };
  }

  public async isMutedAsync(): Promise<boolean> {
    const id = await this.readIdAsync();
    return await this.mainProcess.application.evaluate(({ webContents }, id) => webContents.fromId(id)?.isAudioMuted() === true, id);
  }

  public async isHeardAsync(): Promise<boolean> {
    const id = await this.readIdAsync();
    return await this.mainProcess.application.evaluate(({ webContents }, id) => {
      const contents = webContents.fromId(id);
      return contents?.isCurrentlyAudible() === true && !contents.isAudioMuted();
    }, id);
  }

  public async runAsync(script: string): Promise<unknown> {
    const id = await this.readIdAsync();
    return await this.mainProcess.application.evaluate(({ webContents }, [id, script]) => webContents.fromId(id)?.mainFrame.executeJavaScript(script), [id, script] as const);
  }

  private async readAttachedIdAsync(): Promise<number | null> {
    try {
      return await this.readIdAsync();
    }
    catch (error) {
      if (error instanceof Error && error.message.includes(SoundingTabFixture.UNATTACHED))
        return null;
      throw error;
    }
  }

  private readIdAsync(): Promise<number> {
    return this.page.evaluate(element => "getWebContentsId" in element && typeof element.getWebContentsId === "function" ? Number(element.getWebContentsId()) : 0);
  }
}
