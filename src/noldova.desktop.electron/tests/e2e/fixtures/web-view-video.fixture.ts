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

  public async playAsync(place: string, frame: string | null = null): Promise<void> {
    await this.pages.readAsync(`${WebViewVideoFixture.VIDEO}.then(() => { ${place}; return true; })`, frame);
  }

  public addFrameAsync(): Promise<string> {
    return this.pages.addOtherFrameAsync();
  }

  public controlAsync(isControlled: boolean): Promise<void> {
    return this.pages.controlAsync(isControlled);
  }

  public moveOutAsync(frame: string | null = null): Promise<unknown> {
    return this.mainProcess.application.evaluate(async ({ webContents }, address) => {
      const [guest] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      const page = guest?.mainFrame.framesInSubtree.find(t => address === null ? t.parent === null : t.url === address);
      return await page?.executeJavaScript("video.requestPictureInPicture().then(() => \"moved\", error => error.name)", true) as unknown;
    }, frame);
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

  public async expectHeardAsync(...changes: readonly (readonly [boolean, boolean])[]): Promise<void> {
    await expect.poll(() => this.heard.jsonValue()).toEqual(changes.map(([isOpen, isAskedBack]) => JSON.stringify({ isOpen, isAskedBack })));
    await this.heard.evaluate(kept => kept.splice(0));
  }
}
