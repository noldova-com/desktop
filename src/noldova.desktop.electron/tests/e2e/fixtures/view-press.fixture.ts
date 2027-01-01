/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { expect } from "@playwright/test";

import { FrameReadFixture } from "./frame-read.fixture.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";
import type { IPoint } from "./off-cursor-placement.ts";

export class ViewPressFixture {
  public static readonly PAINTED: string = "performance.getEntriesByName(\"first-contentful-paint\").length > 0";

  private readonly mainProcess: MainProcessFixture;

  public constructor(mainProcess: MainProcessFixture) {
    this.mainProcess = mainProcess;
  }

  public async pressAsync(address: string | null, x: number, y: number, button: "left" | "middle" | "right", isCommandHeld: boolean = false): Promise<boolean> {
    const id = await this.findViewAsync(address);
    const box = await this.readBoxAsync(id);
    if (Object.isNull(box))
      return false;
    return await this.mainProcess.application.evaluate(({ BrowserWindow, webContents }, [wanted, viewX, viewY, left, top, pressed, isHeld]) => {
      const view = webContents.getAllWebContents().find(t => t.id === wanted);
      const host = view?.hostWebContents;
      const bounds = host ? BrowserWindow.fromWebContents(host)?.getContentBounds() : undefined;
      if (view === undefined || bounds === undefined)
        return false;
      const at = { x: left, y: top, globalX: Math.round(bounds.x + viewX + left), globalY: Math.round(bounds.y + viewY + top) };
      const command = process.platform === "darwin" ? "meta" : "control";
      for (const type of ["mouseDown", "mouseUp"] as const)
        view.sendInputEvent({ type, ...at, button: pressed, clickCount: 1, modifiers: isHeld ? [command] : [] });
      return true;
    }, [id, box.x, box.y, x, y, button, isCommandHeld] as const);
  }

  public async findBoxAsync(address: string | null): Promise<IPoint | null> {
    await this.expectPaintedAsync(address ?? 0);
    return await this.readBoxAsync(await this.findViewAsync(address));
  }

  public async expectPaintedAsync(view: number | string): Promise<void> {
    const query = { view, frame: null, script: ViewPressFixture.PAINTED, allowsFailure: true };
    await expect.poll(async () => (await FrameReadFixture.readAsync(this.mainProcess.application, query))?.value,
      { message: "Until a new page is painted, the window can get a press in it instead of the page." }).toBe(true);
  }

  private async readBoxAsync(id: number | null): Promise<IPoint | null> {
    const views = this.mainProcess.window.locator("webview");
    const index = await views.evaluateAll((all, wanted) => all.findIndex(t => {
      try {
        return Reflect.apply(Reflect.get(t, "getWebContentsId"), t, []) === wanted;
      }
      catch {
        return false;
      }
    }), id);
    return index < 0 ? null : await views.nth(index).boundingBox();
  }

  private findViewAsync(address: string | null): Promise<number | null> {
    return this.mainProcess.application.evaluate(({ webContents }, url) => {
      const views = webContents.getAllWebContents().filter(t => t.getType() === "webview").sort((a, b) => a.id - b.id);
      return views.find(t => url === null || t.getURL() === url)?.id ?? null;
    }, address);
  }
}
