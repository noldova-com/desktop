/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import { JsonReader } from "@noldova/context.json";
import { expect } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";

export class MicrophoneFixture {
  public static readonly receiver: string = "clock";
  public static readonly madeUpSound: string = "--use-fake-device-for-media-stream";
  public static readonly closedLine: RegExp = /^main: \S+ The microphone was closed: \w+\.$/u;

  private static readonly LISTENER: string = "desktop-microphone:";
  private static readonly PLACE: { readonly x: number; readonly y: number; readonly width: number; readonly height: number } = { x: 640, y: 400, width: 32, height: 32 };
  private static readonly HEAR_METHOD: string = "clock.hear";

  private readonly mainProcess: MainProcessFixture;

  public constructor(mainProcess: MainProcessFixture) {
    this.mainProcess = mainProcess;
  }

  public static keptYes(): Readonly<Record<string, string>> {
    const kept = JSON.stringify({ receiver: MicrophoneFixture.receiver });
    return Object.fromEntries(["microphone.json", "elevated-microphone.json"].map(t => [path.join("..", "device", t), kept]));
  }

  public async bringInFrontAsync(): Promise<void> {
    await this.mainProcess.application.evaluate(({ app, BrowserWindow }) => {
      const [shown] = BrowserWindow.getAllWindows().filter(t => t.webContents.getURL().startsWith("desktop-window:"));
      if (shown?.isMinimized() === true)
        shown.restore();
      shown?.show();
      app.focus({ steal: true });
      shown?.focus();
    });
    await expect.poll(() => this.mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getFocusedWindow()?.webContents.getURL().startsWith("desktop-window:") ?? false),
      { message: "The app's window is in front" }).toBe(true);
  }

  public async placeAsync(): Promise<void> {
    await this.mainProcess.window.evaluate(({ x, y, width, height }) => {
      const button = document.body.appendChild(document.createElement("button"));
      button.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:${width}px;height:${height}px;z-index:9999`;
    }, MicrophoneFixture.PLACE);
    await PageBridgeFixture.evaluateAsync(this.mainProcess.window, (t, place) => t.placeMicrophone(place), MicrophoneFixture.PLACE);
  }

  public async pressAsync(): Promise<void> {
    const { x, y, width, height } = MicrophoneFixture.PLACE;
    await this.mainProcess.window.mouse.click(x + width / 2, y + height / 2);
  }

  public async startAsync(): Promise<void> {
    await this.bringInFrontAsync();
    await this.placeAsync();
    await expect.poll(async () => {
      if (await this.readStateAsync() === "Off")
        await this.pressAsync();
      return await this.readStateAsync();
    }, { message: "A press on the settled button starts the microphone" }).toBe("Listening");
  }

  public async stopAsync(): Promise<void> {
    await PageBridgeFixture.evaluateAsync(this.mainProcess.window, t => t.stopMicrophone());
  }

  public readStateAsync(): Promise<unknown> {
    return PageBridgeFixture.evaluateAsync(this.mainProcess.window, t => t.readMicrophone());
  }

  public async readHeardAsync(name: string): Promise<number> {
    return JsonReader.fromValue(await PageBridgeFixture.payloadAsync(this.mainProcess.window, MicrophoneFixture.HEAR_METHOD, null)).readInteger(name);
  }

  public countListenersAsync(): Promise<number> {
    return this.mainProcess.application.evaluate(({ webContents }, scheme) => webContents.getAllWebContents().filter(t => t.getURL().startsWith(scheme)).length, MicrophoneFixture.LISTENER);
  }

  public askInListenerAsync(code: string): Promise<unknown> {
    return this.mainProcess.application.evaluate(async ({ webContents }, [scheme, asked]) => {
      const listener = webContents.getAllWebContents().find(t => t.getURL().startsWith(scheme));
      return await listener?.executeJavaScript(`${asked}.then(() => "given", t => t.name)`, true);
    }, [MicrophoneFixture.LISTENER, code] as const);
  }
}
