/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer, type Server } from "node:http";

import "@noldova/context.core";
import { expect } from "@playwright/test";

import { CommandSearchFixture } from "./command-search.fixture.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";

export class MicrophonePageFixture implements AsyncDisposable {
  private readonly mainProcess: Pick<MainProcessFixture, "application" | "window">;
  private readonly server: Server;

  private constructor(mainProcess: Pick<MainProcessFixture, "application" | "window">, server: Server) {
    this.mainProcess = mainProcess;
    this.server = server;
  }

  private get origin(): string {
    const address = this.server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new Error("The server has no port.");
    return `http://127.0.0.1:${address.port}`;
  }

  public static async openAsync(mainProcess: Pick<MainProcessFixture, "application" | "window">): Promise<MicrophonePageFixture> {
    const server = createServer((_request, response) => response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end("<!doctype html><title>Asks</title>"));
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const fixture = new MicrophonePageFixture(mainProcess, server);
    try {
      await fixture.loadAsync();
      return fixture;
    }
    catch (error) {
      await fixture[Symbol.asyncDispose]();
      throw error;
    }
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    this.server.closeAllConnections();
    this.server.close();
    await once(this.server, "close");
  }

  public async askAsync(): Promise<void> {
    await this.runAsync("globalThis.got = 'waiting'; void navigator.mediaDevices.getUserMedia({ audio: true }).then(t => { t.getTracks().forEach(u => u.stop()); globalThis.got = 'given'; }, t => { globalThis.got = t.name; })");
  }

  public async dismissAsync(): Promise<void> {
    const question = this.mainProcess.window.locator("[data-fixture-content=pages-question]");
    await expect(question).toContainText("Microphone");
    await question.getByRole("button", { name: "Dismiss", exact: true }).click();
    await expect(question).toHaveCount(0);
  }

  public async allowAsync(): Promise<void> {
    const choice = `${this.origin} Microphone Allow`;
    const field = this.mainProcess.window.locator("[data-fixture-content=pages-permission]");
    await field.fill(choice);
    await field.press("Enter");
    await expect(field).toHaveAttribute("data-choices", choice);
  }

  public readAnswerAsync(): Promise<unknown> {
    return this.runAsync("globalThis.got");
  }

  private async loadAsync(): Promise<void> {
    const { application, window } = this.mainProcess;
    await application.evaluate(({ systemPreferences }) => {
      systemPreferences.askForMediaAccess = () => Promise.resolve(true);
      systemPreferences.getMediaAccessStatus = () => "granted";
    });
    await CommandSearchFixture.searchAsync(window, "Open the page");
    await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
    await window.keyboard.press("Enter");
    await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
    await PageBridgeFixture.payloadAsync(window, "pages.allow", [this.origin]);
    await PageBridgeFixture.payloadAsync(window, "pages.navigate", { view: 0, url: `${this.origin}/` });
    const view = window.locator("[data-fixture-content=pages-view-0]");
    await expect(view).toHaveAttribute("data-address", `${this.origin}/`);
    await expect(view).toHaveText("Asks");
  }

  private runAsync(code: string): Promise<unknown> {
    return this.mainProcess.application.evaluate(async ({ webContents }, asked) => {
      const [first] = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      return await first?.mainFrame.executeJavaScript(asked, true);
    }, code);
  }
}
