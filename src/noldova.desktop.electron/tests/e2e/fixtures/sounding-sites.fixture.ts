/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { once } from "node:events";
import { createServer, type Server, type ServerResponse } from "node:http";

import "@noldova/context.core";
import { expect } from "@playwright/test";

import { ServerNotListeningException } from "../exceptions/server-not-listening.exception.ts";
import { CommandSearchFixture } from "./command-search.fixture.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";
import { PageBridgeFixture } from "./page-bridge.fixture.ts";
import { SoundingTabFixture } from "./sounding-tab.fixture.ts";

export class SoundingSitesFixture implements AsyncDisposable {
  private static readonly HOST: string = "127.0.0.1";
  private static readonly HELD: string = "/held";
  private static readonly LEAVING: string = "/leaving";
  private static readonly UNPROTECTED: RegExp = /This system protects no secrets, so no web view's session is kept for the next start\./u;
  private static readonly NO_SOUND_DEVICE: RegExp = /^main: ALSA lib /u;
  private static readonly RATE: number = 8000;
  private static readonly PAGE: string = `<!doctype html><title>Sounds</title><body style="margin:0;height:400px;background:white"><script>
    globalThis.presses = 0;
    addEventListener("mousedown", () => presses++);
    const start = async () => {
      const sound = new Audio("/tone.wav");
      sound.loop = true;
      globalThis.sound = sound;
      globalThis.outcome = await sound.play().then(() => "plays", t => t.name);
    };
    start();
  </script></body>`;

  private readonly mainProcess: MainProcessFixture;
  private readonly server: Server;
  private readonly held: Map<string, ServerResponse> = new Map();
  private readonly asked: string[] = [];
  private count: number = 0;

  private constructor(mainProcess: MainProcessFixture) {
    this.mainProcess = mainProcess;
    this.server = createServer((request, response) => {
      const path = request.url ?? String.empty;
      this.asked.push(path);
      if (path === SoundingSitesFixture.LEAVING)
        response.writeHead(302, { Location: `${this.other}${SoundingSitesFixture.HELD}-redirected` }).end();
      else if (path.startsWith(SoundingSitesFixture.HELD))
        this.held.set(path, response);
      else if (path === "/tone.wav")
        response.writeHead(200, { "Content-Type": "audio/wav" }).end(SoundingSitesFixture.createTone());
      else
        SoundingSitesFixture.show(response);
    });
  }

  public get known(): string {
    return this.locate("known.localhost");
  }

  public get other(): string {
    return this.locate("other.localhost");
  }

  public static async openAsync(mainProcess: MainProcessFixture,
    prepareAsync: (sites: SoundingSitesFixture) => Promise<void> = t => t.openModuleAsync()): Promise<SoundingSitesFixture> {
    await mainProcess.stopTracingAsync();
    await mainProcess.restartAsync();
    const sites = new SoundingSitesFixture(mainProcess);
    sites.server.listen(0, SoundingSitesFixture.HOST);
    await once(sites.server, "listening");
    try {
      await prepareAsync(sites);
      return sites;
    }
    catch (error) {
      await sites.closeAsync();
      throw error;
    }
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    this.mainProcess.acceptFailures(SoundingSitesFixture.UNPROTECTED);
    this.mainProcess.acceptFailures(SoundingSitesFixture.NO_SOUND_DEVICE);
    await this.closeAsync();
  }

  public async openTabAsync(address: string): Promise<SoundingTabFixture> {
    const tab = await SoundingTabFixture.openAsync(this.mainProcess, ++this.count, address);
    await this.allowAsync();
    return tab;
  }

  public async reloadAsync(tab: SoundingTabFixture, address: string): Promise<void> {
    await this.mainProcess.window.reload();
    await tab.waitForViewsAsync();
    await this.allowAsync();
    await PageBridgeFixture.evaluateAsync(this.mainProcess.window, (t, [view, url]) => t.navigateWebView("pages", view, url, true), [await tab.readViewAsync(), address] as const);
  }

  public async openPageAsync(address: string): Promise<SoundingTabFixture> {
    const tab = await this.openTabAsync(address);
    await tab.showAsync(address);
    return tab;
  }

  public async setAsync(tab: SoundingTabFixture, origin: string, setting: string): Promise<void> {
    await tab.choices.fill(`${origin} Autoplay ${setting}`);
    await tab.choices.press("Enter");
    await expect(tab.choices).toHaveAttribute("data-choices", new RegExp(RegExp.escape(`${origin} Autoplay ${setting}`), "u"));
  }

  public countOf(path: string): number {
    return this.asked.filter(t => t === path).length;
  }

  public async waitForHeldAsync(path: string): Promise<void> {
    await expect.poll(() => this.held.has(path)).toBe(true);
  }

  public release(path: string, status: number = 200): void {
    const response = this.held.get(path);
    this.held.delete(path);
    if (Object.isUndefined(response))
      return;
    if (status === 200)
      SoundingSitesFixture.show(response);
    else
      response.writeHead(status).end();
  }

  public releaseAsDownload(path: string): void {
    this.held.get(path)?.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Disposition": "attachment; filename=\"kept.bin\"" }).end("kept");
    this.held.delete(path);
  }

  private async openModuleAsync(): Promise<void> {
    const { window } = this.mainProcess;
    await CommandSearchFixture.searchAsync(window, "Open the page");
    await expect(window.getByRole("option").first()).toHaveAttribute("data-item", "desktop.commands/pages.openPage");
    await window.keyboard.press("Enter");
    await expect(window.locator("[data-fixture-content=pages-view-1]")).toHaveAttribute("data-view", /./);
  }

  private async closeAsync(): Promise<void> {
    this.server.closeAllConnections();
    this.server.close();
    await once(this.server, "close");
  }

  private async allowAsync(): Promise<void> {
    await PageBridgeFixture.payloadAsync(this.mainProcess.window, "pages.allow", [this.known, this.other]);
  }

  private locate(host: string): string {
    const address = this.server.address();
    if (Object.isNull(address) || Object.isString(address))
      throw new ServerNotListeningException();
    return `http://${host}:${address.port}`;
  }

  private static show(response: ServerResponse): void {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(SoundingSitesFixture.PAGE);
  }

  private static createTone(): Buffer {
    const samples = SoundingSitesFixture.RATE;
    const tone = Buffer.alloc(44 + samples);
    tone.write("RIFF", 0);
    tone.writeUInt32LE(36 + samples, 4);
    tone.write("WAVEfmt ", 8);
    tone.writeUInt32LE(16, 16);
    tone.writeUInt16LE(1, 20);
    tone.writeUInt16LE(1, 22);
    tone.writeUInt32LE(samples, 24);
    tone.writeUInt32LE(samples, 28);
    tone.writeUInt16LE(1, 32);
    tone.writeUInt16LE(8, 34);
    tone.write("data", 36);
    tone.writeUInt32LE(samples, 40);
    for (let sample = 0; sample < samples; sample++)
      tone[44 + sample] = 128 + Math.round(60 * Math.sin(sample * 2 * Math.PI * 440 / samples));
    return tone;
  }
}
