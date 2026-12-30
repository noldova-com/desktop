/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { writeFile } from "node:fs/promises";

import "@noldova/context.core";
import { type Locator, type TestInfo, expect } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";
import type { ITabSwitchArea, ITabSwitchRecord, ITabSwitchRecorder } from "./page-globals.d.ts";
import { TabDragFixture } from "./tab-drag.fixture.ts";

interface ISwitch {
  readonly name: string;
  readonly start: number;
  readonly end: number;
}

interface IRecorderStart {
  readonly url: string;
  readonly style: string;
}

interface ISettledQuery {
  readonly key: string;
  readonly from: number;
}

interface IRecorderPlace {
  readonly placed: ITabSwitchArea;
  readonly inner: number;
}

const HOLD_LIMIT: number = 60_000;
const stillStyle: string = "*, *::before, *::after { animation: none !important; transition: none !important; caret-color: transparent !important; "
  + "scroll-behavior: auto !important; scrollbar-width: none !important; } "
  + "[data-fixture-content^=notes-wrapping] { display: none !important; }";

export class TabSwitchRecorderFixture {
  private readonly mainProcess: MainProcessFixture;
  private readonly switches: ISwitch[] = [];

  private constructor(mainProcess: MainProcessFixture) {
    this.mainProcess = mainProcess;
  }

  public static async startAsync(mainProcess: MainProcessFixture, name: string, key: string): Promise<TabSwitchRecorderFixture> {
    const window = mainProcess.window;
    await window.mouse.move(0, 0);
    const box = await window.locator(`[data-tab-content="${key}"]`).boundingBox();
    if (Object.isNull(box))
      throw new Error(`The tab content of ${key} has no box.`);
    await window.evaluate(limit => {
      globalThis.desktopTabHoldLimit = limit;
    }, HOLD_LIMIT);
    await TabSwitchRecorderFixture.startRecorderAsync(mainProcess, { url: window.url(), style: stillStyle });
    const recorder = new TabSwitchRecorderFixture(mainProcess);
    const placed: ITabSwitchArea = { x: Math.round(box.x), y: Math.round(box.y), width: Math.round(box.width), height: Math.round(box.height) };
    await recorder.placeAsync({ placed, inner: await window.evaluate(() => innerWidth) });
    const since = await recorder.nowAsync();
    await recorder.waitForRestAsync(name, since);
    return recorder;
  }

  private static startRecorderAsync(mainProcess: MainProcessFixture, start: IRecorderStart): Promise<void> {
    return mainProcess.application.evaluate(async ({ webContents }, { url, style }) => {
      const shell = webContents.getAllWebContents().find(t => t.getURL() === url);
      if (Object.isUndefined(shell))
        throw new Error(`No web contents shows ${url}.`);
      await shell.insertCSS(style);
      await shell.executeJavaScript("new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(true))))");
      const recorder: ITabSwitchRecorder = { area: null, width: 0, tick: 0, distinct: [], images: [], frames: [], atRest: new Map() };
      shell.beginFrameSubscription(false, image => {
        const at = performance.timeOrigin + performance.now();
        if (Object.isNull(recorder.area) || recorder.width === 0)
          return;
        const scale = image.getSize().width / recorder.width;
        const inset = 2;
        const cropped = image.crop({
          x: Math.ceil((recorder.area.x + inset) * scale), y: Math.ceil((recorder.area.y + inset) * scale),
          width: Math.floor((recorder.area.width - 2 * inset) * scale), height: Math.floor((recorder.area.height - 2 * inset) * scale)
        });
        const bitmap = cropped.toBitmap();
        let index = recorder.distinct.findIndex(t => t.equals(bitmap));
        if (index < 0 && recorder.distinct.length < 64) {
          index = recorder.distinct.push(bitmap) - 1;
          recorder.images.push(() => cropped.toPNG());
        }
        recorder.frames.push({ at, index });
      });
      globalThis.tabSwitchFrames = recorder;
    }, start);
  }

  private static imageOf(record: ITabSwitchRecord, index: number): Buffer {
    const image = record.images.at(index);
    if (Object.isUndefined(image))
      throw new Error(`The recorder kept no image ${String(index)}.`);
    return Buffer.from(image, "base64");
  }

  public async switchAsync(target: Locator, name: string, key: string, content: string): Promise<void> {
    const window = this.mainProcess.window;
    const start = await this.nowAsync();
    await target.dispatchEvent("click");
    await expect(TabDragFixture.tab(window, key)).toHaveAttribute("aria-selected", "true");
    await expect(window.locator(`[data-tab-content="${key}"] [data-fixture-content=${content}]`)).toBeVisible();
    const drawn = await this.nowAsync();
    await this.waitForRestAsync(name, drawn);
    this.switches.push({ name, start, end: await this.nowAsync() });
  }

  public async expectNoOtherFrameAsync(testInfo: TestInfo, names: readonly string[]): Promise<void> {
    const record = await this.readAsync();
    const restIndexes = new Set(record.atRest.map(t => t.index));
    const others = [...new Set(record.frames.filter(t => !restIndexes.has(t.index)).map(t => t.index))];
    for (const index of others.filter(t => t >= 0).slice(0, 5))
      await writeFile(testInfo.outputPath(`frame-${String(index)}.png`), TabSwitchRecorderFixture.imageOf(record, index));
    for (const rest of record.atRest)
      await writeFile(testInfo.outputPath(`${rest.name}-at-rest.png`), TabSwitchRecorderFixture.imageOf(record, rest.index));
    const rests = record.atRest.map(t => `${t.name} at rest: frame-${String(t.index)}`);
    const timelines = this.switches.map(t => `${t.name}: ${record.frames.filter(f => f.at >= t.start && f.at <= t.end)
      .map(f => `${String(Math.round(f.at - t.start))} ms frame-${String(f.index)}`).join(", ")}`);
    await writeFile(testInfo.outputPath("switches.txt"), [...rests, ...timelines].join("\n"));
    await testInfo.attach("switches.txt", { path: testInfo.outputPath("switches.txt"), contentType: "text/plain" });
    const first = this.switches.at(0);
    const last = this.switches.at(-1);
    if (Object.isUndefined(first) || Object.isUndefined(last))
      throw new Error("The test made no switch.");

    expect([record.atRest.map(t => t.name).sort(), restIndexes.size]).toEqual([names, names.length]);
    expect(this.switches.map(t => `${t.name}: ${String(record.frames.filter(f => f.at >= t.start && f.at <= t.end && !restIndexes.has(f.index)).length)} `
      + "frames of neither tab"))
      .toEqual(this.switches.map(t => `${t.name}: 0 frames of neither tab`));
    expect(record.frames.filter(t => t.at >= first.start && t.at <= last.end && !restIndexes.has(t.index)).length).toBe(0);
  }

  private async waitForRestAsync(name: string, from: number): Promise<void> {
    await expect.poll(() => this.settledAsync({ key: name, from }), { message: `the window presents ${name} at rest`, timeout: 30_000 })
      .toBe(true);
  }

  private placeAsync(place: IRecorderPlace): Promise<void> {
    return this.mainProcess.application.evaluate((_electron, { placed, inner }) => {
      const recorder = globalThis.tabSwitchFrames;
      if (Object.isUndefined(recorder))
        throw new Error("The tab switch recorder isn't started.");
      recorder.area = placed;
      recorder.width = inner;
    }, place);
  }

  private nowAsync(): Promise<number> {
    return this.mainProcess.application.evaluate(() => performance.timeOrigin + performance.now());
  }

  private async settledAsync(query: ISettledQuery): Promise<boolean> {
    const isSettled = await this.mainProcess.application.evaluate((_electron, { key, from }) => {
      const recorder = globalThis.tabSwitchFrames;
      if (Object.isUndefined(recorder))
        throw new Error("The tab switch recorder isn't started.");
      const [first, second] = recorder.frames.filter(t => t.at >= from).slice(-2);
      if (Object.isUndefined(first) || Object.isUndefined(second) || first.index < 0 || first.index !== second.index)
        return false;
      const known = recorder.atRest.get(key);
      if (Object.isUndefined(known))
        recorder.atRest.set(key, second.index);
      return Object.isUndefined(known) || known === second.index;
    }, query);
    if (!isSettled)
      await this.mainProcess.application.evaluate(async ({ webContents }, url) => {
        const recorder = globalThis.tabSwitchFrames;
        const shell = webContents.getAllWebContents().find(t => t.getURL() === url);
        if (Object.isUndefined(recorder) || Object.isUndefined(shell))
          throw new Error(`The tab switch recorder isn't started, or no web contents shows ${url}.`);
        recorder.tick++;
        await shell.executeJavaScript(`document.documentElement.style.outline = "1px solid rgb(${String(recorder.tick % 2)}, 0, 0)"; `
          + "document.documentElement.style.outlineOffset = \"-1px\"; true");
      }, this.mainProcess.window.url());
    return isSettled;
  }

  private readAsync(): Promise<ITabSwitchRecord> {
    return this.mainProcess.application.evaluate(() => {
      const recorder = globalThis.tabSwitchFrames;
      if (Object.isUndefined(recorder))
        throw new Error("The tab switch recorder isn't started.");
      const record: ITabSwitchRecord = {
        frames: recorder.frames,
        atRest: [...recorder.atRest.entries()].map(([name, index]) => ({ name, index })),
        images: recorder.images.map(t => t().toString("base64"))
      };
      return record;
    });
  }
}
