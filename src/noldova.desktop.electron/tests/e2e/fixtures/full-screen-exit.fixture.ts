/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";

export class FullScreenExitFixture {
  private readonly mainProcess: MainProcessFixture;

  public constructor(mainProcess: MainProcessFixture) {
    this.mainProcess = mainProcess;
  }

  public holdHostsEscapeAsync(isHeld: boolean): Promise<void> {
    return this.mainProcess.application.evaluate(({ webContents }, held) => {
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      if (first === undefined)
        return;
      Reflect.deleteProperty(first, "sendInputEvent");
      if (!held) {
        first.sendInputEvent({ type: "keyDown", keyCode: "Escape" });
        return;
      }
      const send = first.sendInputEvent.bind(first);
      first.sendInputEvent = input => {
        if (!("keyCode" in input) || input.keyCode !== "Escape")
          send(input);
      };
    }, isHeld);
  }

  public async holdAsync(): Promise<void> {
    await this.holdHostsEscapeAsync(true);
    await this.mainProcess.window.evaluate(() => {
      document.exitFullscreen = () => {
        document.documentElement.dataset["askedToLeave"] = "yes";
        return new Promise<void>(() => undefined);
      };
    });
  }

  public releaseAsync(): Promise<void> {
    return this.mainProcess.window.evaluate(() => {
      Reflect.deleteProperty(document, "exitFullscreen");
      return document.exitFullscreen();
    });
  }

  public async waitUntilAskedAsync(): Promise<void> {
    const window = this.mainProcess.window;
    await expect(window.locator("html")).toHaveAttribute("data-asked-to-leave", "yes");
    expect(await window.evaluate(() => document.fullscreenElement?.tagName)).toBe("WEBVIEW");
  }

  public async noteFocusAsync(selector: string): Promise<void> {
    await this.mainProcess.window.evaluate(t => addEventListener("focusin", event => {
      if (event.target instanceof Element && event.target.matches(t))
        document.documentElement.dataset["focusPassed"] = "yes";
    }, true), selector);
  }

  public hasFocusAsync(selector: string): Promise<boolean> {
    return this.mainProcess.window.evaluate(t => document.querySelector(":focus")?.matches(t) === true, selector);
  }

  public async typeIntoAsync(selector: string): Promise<void> {
    const window = this.mainProcess.window;
    await window.evaluate(t => addEventListener("keydown", event => {
      document.documentElement.dataset["typedInto"] = String(event.target instanceof Element && event.target.matches(t));
    }, { capture: true, once: true }), selector);
    await window.keyboard.press("x");
    await expect(window.locator("html")).toHaveAttribute("data-typed-into", "true");
  }
}
