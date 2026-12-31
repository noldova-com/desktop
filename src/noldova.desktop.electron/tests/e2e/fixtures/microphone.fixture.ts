/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from "node:crypto";
import { stat, writeFile } from "node:fs/promises";
import { userInfo } from "node:os";
import path from "node:path";

import { JsonReader } from "@noldova/context.json";
import { SystemCommand, WindowsAccount } from "@noldova/desktop.runtime";
import { expect, type Page } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";

export class MicrophoneFixture {
  public static readonly receiver: string = "clock";
  public static readonly madeUpSound: string = "--use-fake-device-for-media-stream";
  public static readonly closedLine: RegExp = /^main: \S+ The microphone was closed: \w+\.$/u;

  private static readonly LISTENER: string = "desktop-microphone:";
  private static readonly PLACE: { readonly x: number; readonly y: number; readonly width: number; readonly height: number } = { x: 640, y: 400, width: 32, height: 32 };
  private static readonly TIME_LIMIT: number = 300_000;
  private static readonly HEAR_METHOD: string = "clock.hear";

  private readonly mainProcess: MainProcessFixture;
  private readonly other: Page | null;

  public constructor(mainProcess: MainProcessFixture, other: Page | null = null) {
    this.mainProcess = mainProcess;
    this.other = other;
  }

  private get window(): Page {
    return this.other ?? this.mainProcess.window;
  }

  public static async allowAsync(mainProcess: MainProcessFixture): Promise<void> {
    const { ino, birthtimeNs } = await stat(mainProcess.deviceDirectory, { bigint: true });
    const { uid, username } = userInfo();
    const identity = process.platform === "win32" ? await new WindowsAccount(new SystemCommand(), process.env).readIdentifierAsync() : [uid, username];
    const owner = createHash("sha256").update(JSON.stringify([identity, String(ino), String(birthtimeNs)])).digest("hex");
    await writeFile(path.join(mainProcess.deviceDirectory, mainProcess.instanceFileOf("microphone.json")), JSON.stringify({ receiver: MicrophoneFixture.receiver, owner }));
    await mainProcess.reopenAsync();
  }

  public async openOtherAsync(): Promise<MicrophoneFixture> {
    const opened = this.mainProcess.application.waitForEvent("window");
    await this.window.keyboard.press("ControlOrMeta+Shift+N");
    const other = await opened;
    await expect(other.locator("[data-fixture-content=notes-list]")).toBeVisible();
    return new MicrophoneFixture(this.mainProcess, other);
  }

  public async closeWindowAsync(): Promise<void> {
    const closed = this.window.waitForEvent("close");
    await (await this.mainProcess.application.browserWindow(this.window)).evaluate(t => t.close());
    await closed;
  }

  public async endWindowPageAsync(): Promise<void> {
    await this.mainProcess.application.evaluate(({ dialog }) => {
      dialog.showMessageBox = () => Promise.resolve({ response: 0, checkboxChecked: false });
    });
    await (await this.mainProcess.application.browserWindow(this.window)).evaluate(t => t.webContents.forcefullyCrashRenderer());
  }

  public async bringInFrontAsync(): Promise<void> {
    const shown = await this.mainProcess.application.browserWindow(this.window);
    await shown.evaluate(t => {
      if (t.isMinimized())
        t.restore();
      t.show();
    });
    await this.mainProcess.application.evaluate(({ app }) => app.focus({ steal: true }));
    await shown.evaluate(t => t.focus());
    await expect.poll(() => shown.evaluate(t => t.isFocused()), { message: "The app's window is in front" }).toBe(true);
  }

  public async holdTimeLimitAsync(): Promise<void> {
    await this.mainProcess.application.evaluate((_electron, limit) => {
      const start = globalThis.setTimeout;
      Reflect.set(globalThis, "setTimeout", (act: () => void, milliseconds?: number, ...values: unknown[]) => {
        if (milliseconds === limit)
          Reflect.set(globalThis, "microphoneTimeOver", act);
        return Reflect.apply(start, globalThis, [act, milliseconds, ...values]);
      });
    }, MicrophoneFixture.TIME_LIMIT);
  }

  public async passTimeLimitAsync(): Promise<void> {
    expect(await this.mainProcess.application.evaluate(() => {
      const act: unknown = Reflect.get(globalThis, "microphoneTimeOver");
      if (typeof act !== "function")
        return false;
      act();
      return true;
    })).toBe(true);
  }

  public async placeAsync(): Promise<void> {
    await this.window.evaluate(({ x, y, width, height }) => {
      const button = document.body.appendChild(document.createElement("button"));
      button.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:${width}px;height:${height}px;z-index:9999`;
    }, MicrophoneFixture.PLACE);
    await PageBridgeFixture.evaluateAsync(this.window, (t, place) => t.placeMicrophone(place), MicrophoneFixture.PLACE);
  }

  public async pressAsync(): Promise<void> {
    const { x, y, width, height } = MicrophoneFixture.PLACE;
    await this.window.mouse.click(x + width / 2, y + height / 2);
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
    await PageBridgeFixture.evaluateAsync(this.window, t => t.stopMicrophone());
  }

  public readStateAsync(): Promise<unknown> {
    return PageBridgeFixture.evaluateAsync(this.window, t => t.readMicrophone());
  }

  public async readHeardAsync(name: string): Promise<number> {
    return JsonReader.fromValue(await PageBridgeFixture.payloadAsync(this.window, MicrophoneFixture.HEAR_METHOD, null)).readInteger(name);
  }

  public async stopHearingAsync(): Promise<void> {
    await PageBridgeFixture.payloadAsync(this.window, "clock.stopHearing", null);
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
