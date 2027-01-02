/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect } from "@playwright/test";
import type { Rectangle, WebContentsView as ContentsView } from "electron";

import type { MainProcessFixture } from "./main-process.fixture.ts";
import type { IPoint } from "./off-cursor-placement.ts";

export class WindowLayerFixture {
  private static readonly NAME: string = "desktop-menus";
  private static readonly CHANNEL: string = "desktop:coveredAreas";

  private readonly mainProcess: MainProcessFixture;

  public constructor(mainProcess: MainProcessFixture) {
    this.mainProcess = mainProcess;
  }

  public async coverAsync(area: Rectangle): Promise<void> {
    await this.mainProcess.application.evaluate(({ BrowserWindow, WebContentsView }, [bounds, channel]) => {
      const [window] = BrowserWindow.getAllWindows();
      const view = new WebContentsView();
      view.setBackgroundColor("#b0c4de");
      view.setBounds(bounds);
      window?.contentView.addChildView(view);
      window?.webContents.send(channel, { areas: [bounds] });
    }, [area, WindowLayerFixture.CHANNEL] as const);
  }

  public async uncoverAsync(): Promise<void> {
    await this.mainProcess.application.evaluate(({ BrowserWindow }, channel) => {
      BrowserWindow.getAllWindows()[0]?.webContents.send(channel, { areas: [] });
    }, WindowLayerFixture.CHANNEL);
  }

  public readViewsAsync(): Promise<readonly string[]> {
    return this.mainProcess.application.evaluate(({ BrowserWindow }) => {
      const [window] = BrowserWindow.getAllWindows();
      const layers = window?.contentView.children.slice(1) ?? [];
      return [`page ${String(window?.webContents.isFocused())}`, ...layers.map(t => {
        const isFocused = "webContents" in t && (t as ContentsView).webContents.isFocused();
        return `layer ${t.getVisible() ? "shown" : "hidden"} ${String(isFocused)}`;
      })];
    });
  }

  public readRowsAsync(selector: string): Promise<readonly string[]> {
    return this.mainProcess.window.evaluate(([name, rows]) =>
      [...globalThis.open("", name)?.document.querySelectorAll(rows) ?? []].map(t => t.textContent.trim()), [WindowLayerFixture.NAME, selector] as const);
  }

  public readWholeAsync(selector: string): Promise<readonly boolean[]> {
    return this.mainProcess.window.evaluate(([name, rows]) => {
      const layer = globalThis.open("", name);
      return [...layer?.document.querySelectorAll(rows) ?? []].map(t => {
        const { left, top, right, bottom } = t.getBoundingClientRect();
        return layer !== null && left >= 0 && top >= 0 && right <= layer.innerWidth && bottom <= layer.innerHeight;
      });
    }, [WindowLayerFixture.NAME, selector] as const);
  }

  public readReachAsync(): Promise<readonly boolean[]> {
    return this.mainProcess.window.evaluate(name => {
      const layer = globalThis.open("", name);
      return ["desktop", "require", "process"].map(t => layer !== null && t in layer);
    }, WindowLayerFixture.NAME);
  }

  public async waitForKeyboardAsync(): Promise<void> {
    await expect.poll(() => this.readViewsAsync()).toEqual(expect.arrayContaining(["page false", "layer shown true"]));
    await this.mainProcess.window.evaluate(async name => {
      const layer = globalThis.open("", name);
      for (const shown of [globalThis, layer, globalThis, layer])
        await new Promise(resolve => shown?.requestAnimationFrame(resolve));
    }, WindowLayerFixture.NAME);
  }

  public async leaveWindowAsync(): Promise<void> {
    await this.mainProcess.application.evaluate(async ({ BrowserWindow }) => {
      const [window] = BrowserWindow.getAllWindows();
      const left = new Promise<void>(resolve => void window?.once("blur", () => resolve()));
      const other = new BrowserWindow({ width: 300, height: 200 });
      other.focus();
      await left;
      other.destroy();
      window?.focus();
    });
  }

  public findRowAsync(selector: string, text: string): Promise<IPoint> {
    return this.mainProcess.window.evaluate(([name, rows, wanted]) => {
      const rowsOf = [...globalThis.open("", name)?.document.querySelectorAll(rows) ?? []];
      const row = rowsOf.find(t => t.textContent.trim() === wanted) ?? rowsOf.find(t => t.textContent.includes(wanted));
      const { left, top, width, height } = row?.getBoundingClientRect() ?? new DOMRect();
      return { x: Math.round(left + width / 2), y: Math.round(top + height / 2) };
    }, [WindowLayerFixture.NAME, selector, text] as const);
  }

  public async pressRowAsync(selector: string, text: string): Promise<void> {
    const place = await this.findRowAsync(selector, text);
    await this.mainProcess.application.evaluate(({ BrowserWindow }, { x, y }) => {
      const views = BrowserWindow.getAllWindows()[0]?.contentView.children ?? [];
      const layer = views.map(t => (t as ContentsView).webContents).find((t, index) => index > 0 && t.getURL() === "about:blank");
      layer?.focus();
      for (const type of ["mouseDown", "mouseUp"] as const)
        layer?.sendInputEvent({ type, x, y, button: "left", clickCount: 1 });
    }, place);
  }

  public async typeAsync(text: string): Promise<void> {
    await this.mainProcess.application.evaluate(({ webContents }, keyCode) =>
      webContents.getFocusedWebContents()?.sendInputEvent({ type: "char", keyCode }), text);
  }

  public async pressAsync(key: string): Promise<void> {
    await this.mainProcess.application.evaluate(({ webContents }, keyCode) => {
      const focused = webContents.getFocusedWebContents();
      focused?.sendInputEvent({ type: "keyDown", keyCode });
      if (keyCode === "Enter")
        focused?.sendInputEvent({ type: "char", keyCode: "\r" });
      focused?.sendInputEvent({ type: "keyUp", keyCode });
    }, key);
  }
}
