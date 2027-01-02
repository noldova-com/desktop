/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";
import { WebViewPrintFixture } from "./web-view-print.fixture.ts";

export class WebViewSoundFixture {
  private static readonly PAGE: string = "/plain";
  private static readonly UNUSED_HOST: string = "unused.localhost";
  private static readonly SOUND: string = `(() => {
      const samples = 8000;
      const bytes = new DataView(new ArrayBuffer(44 + samples));
      const write = (at, text) => [...text].forEach((letter, index) => bytes.setUint8(at + index, letter.charCodeAt(0)));
      write(0, "RIFF");
      bytes.setUint32(4, 36 + samples, true);
      write(8, "WAVEfmt ");
      bytes.setUint32(16, 16, true);
      bytes.setUint16(20, 1, true);
      bytes.setUint16(22, 1, true);
      bytes.setUint32(24, samples, true);
      bytes.setUint32(28, samples, true);
      bytes.setUint16(32, 1, true);
      bytes.setUint16(34, 8, true);
      write(36, "data");
      bytes.setUint32(40, samples, true);
      for (let sample = 0; sample < samples; sample++)
        bytes.setUint8(44 + sample, 128);
      return new Audio(URL.createObjectURL(new Blob([bytes], { type: "audio/wav" }))).play();
    })()`;
  private static readonly VIDEO: string = `(() => {
      const canvas = document.createElement("canvas");
      canvas.getContext("2d").fillRect(0, 0, 10, 10);
      const video = document.createElement("video");
      video.muted = true;
      video.srcObject = canvas.captureStream();
      return video.play();
    })()`;

  private readonly mainProcess: MainProcessFixture;
  private readonly pages: WebViewPrintFixture;

  private constructor(mainProcess: MainProcessFixture, pages: WebViewPrintFixture) {
    this.mainProcess = mainProcess;
    this.pages = pages;
  }

  public static async openAsync(mainProcess: MainProcessFixture): Promise<WebViewSoundFixture> {
    await mainProcess.stopTracingAsync();
    await mainProcess.restartAsync();
    const sounds = new WebViewSoundFixture(mainProcess, await WebViewPrintFixture.openAsync(mainProcess));
    await sounds.loadAsync();
    return sounds;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await this.pages[Symbol.asyncDispose]();
  }

  public loadAsync(): Promise<void> {
    return this.pages.loadAsync(WebViewSoundFixture.PAGE, "complete", this.pages.otherOrigin);
  }

  public playSoundAsync(): Promise<unknown> {
    return this.pages.readAsync(WebViewSoundFixture.tell(WebViewSoundFixture.SOUND));
  }

  public playMutedVideoAsync(): Promise<unknown> {
    return this.pages.readAsync(WebViewSoundFixture.tell(WebViewSoundFixture.VIDEO));
  }

  public pressAsync(): Promise<void> {
    return this.pages.pressAsync(50, 20);
  }

  public controlAsync(isControlled: boolean): Promise<void> {
    return this.pages.controlAsync(isControlled);
  }

  public async clickAsAgentAsync(): Promise<unknown> {
    await this.pages.clickAsAgentAsync(50, 20);
    return await this.pages.readAsync("navigator.userActivation.hasBeenActive");
  }

  public isSilentAsync(): Promise<boolean | undefined> {
    return this.mainProcess.application.evaluate(({ webContents }) =>
      webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id)[0]?.isAudioMuted());
  }

  public async openPopUpOnPressAsync(isOwnSite: boolean): Promise<void> {
    const { otherOrigin } = this.pages;
    const origin = isOwnSite ? otherOrigin : otherOrigin.replace("localhost", WebViewSoundFixture.UNUSED_HOST);
    await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.allow", [otherOrigin, origin]);
    await this.pages.readAsync(`document.addEventListener("click", () => open(${JSON.stringify(`${origin}/pop-up`)}, "sounds", "width=300,height=200"), { once: true }); true`);
    await this.pressAsync();
  }

  public async openEmptyPopUpOnPressAsync(): Promise<void> {
    await this.pages.readAsync(`document.addEventListener("click", () => {
      const filled = open("", "filled", "width=300,height=200");
      filled.document.write("<p>filled</p>");
    }, { once: true }); true`);
    await this.pressAsync();
  }

  public pressInPopUpAsync(): Promise<void> {
    return this.mainProcess.application.evaluate(({ BrowserWindow }) => {
      const contents = BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null)?.webContents;
      for (const type of ["mouseDown", "mouseUp"] as const)
        contents?.sendInputEvent({ type, x: 50, y: 50, button: "left", clickCount: 1 });
    });
  }

  public readEmptyPopUpAsync(): Promise<string | null> {
    return this.mainProcess.application.evaluate(({ BrowserWindow }) => {
      const contents = BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null)?.webContents;
      return contents === undefined ? null : `${contents.getURL()} ${contents.isAudioMuted() ? "silent" : "heard"}`.trim();
    });
  }

  public playInPopUpAsync(): Promise<unknown> {
    return this.mainProcess.application.evaluate(async ({ BrowserWindow }, script) => {
      const contents = BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null && t.webContents.getURL().endsWith("/pop-up"))?.webContents;
      if (contents === undefined || contents.isLoading())
        return null;
      await contents.executeJavaScript(script);
      return contents.isAudioMuted() ? "silent" : "heard";
    }, WebViewSoundFixture.tell(WebViewSoundFixture.SOUND));
  }

  public async closePopUpAsync(): Promise<number> {
    await this.mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(t => t.getParentWindow() !== null)?.close());
    await expect.poll(() => this.mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().some(t => t.getParentWindow() !== null))).toBe(false);
    return this.mainProcess.acceptFailures(/^main: \S+ Web view \d+ opened a pop-up for a page's popup request on the person's press$/u).length;
  }

  private static tell(script: string): string {
    return `${script}.then(() => "plays", error => error.name)`;
  }
}
