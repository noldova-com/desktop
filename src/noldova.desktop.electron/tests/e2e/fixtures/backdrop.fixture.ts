/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

import "@noldova/context.core";

import { ScreenUnreadableException } from "../exceptions/screen-unreadable.exception.ts";
import type { MainProcessFixture } from "./main-process.fixture.ts";
import { WaitFixture } from "./wait.fixture.ts";

export class BackdropFixture {
  private static readonly PROGRAM: string = "/usr/sbin/screencapture";
  private static readonly READABLE_CONTRAST: number = 200;
  private static readonly SHOW_TIMEOUT: number = 10_000;
  private static readonly REACH: number = 12;
  private static readonly HEIGHT: number = 40;

  public static async showAsync(mainProcess: MainProcessFixture): Promise<void> {
    await mainProcess.application.evaluate(({ BrowserWindow }) => {
      const [window] = BrowserWindow.getAllWindows();
      if (window === undefined)
        throw new Error("The app has no window.");
      const { x, y, width, height } = window.getBounds();
      const half = Math.round(width / 2);
      for (const [left, across, backgroundColor] of [[x, half, "#000000"], [x + half, width - half, "#FFFFFF"]] as const) {
        const side = new BrowserWindow({ x: left, y, width: across, height, backgroundColor, frame: false, hasShadow: false, roundedCorners: false, focusable: false, show: false });
        side.showInactive();
        side.moveTop();
      }
    });
    let contrast: number | null = null;
    const isReadable = await WaitFixture.holdsWithinAsync(async () => {
      contrast = await BackdropFixture.findContrastAsync(mainProcess);
      return !Object.isNull(contrast) && contrast > BackdropFixture.READABLE_CONTRAST;
    }, BackdropFixture.SHOW_TIMEOUT);
    if (!isReadable)
      throw new ScreenUnreadableException(contrast);
    await mainProcess.application.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().find(t => t.isFocusable())?.moveTop());
  }

  public static async readContrastAsync(mainProcess: MainProcessFixture): Promise<number> {
    const contrast = await BackdropFixture.findContrastAsync(mainProcess);
    if (Object.isNull(contrast))
      throw new ScreenUnreadableException(contrast);
    return contrast;
  }

  private static async findContrastAsync(mainProcess: MainProcessFixture): Promise<number | null> {
    const { x, y, width, height } = await mainProcess.application.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows().find(t => t.isFocusable());
      if (window === undefined)
        throw new Error("The app has no window.");
      return window.getBounds();
    });
    const folder = await mkdtemp(path.join(os.tmpdir(), "backdrop-"));
    try {
      const file = path.join(folder, "screen.png");
      const area = [x + Math.round(width / 2) - BackdropFixture.REACH, y + Math.round((height - BackdropFixture.HEIGHT) / 2), 2 * BackdropFixture.REACH, BackdropFixture.HEIGHT];
      await promisify(execFile)(BackdropFixture.PROGRAM, ["-x", "-t", "png", "-R", area.join(","), file]);
      return await mainProcess.application.evaluate(({ nativeImage }, picture) => {
        const image = nativeImage.createFromPath(picture);
        const size = image.getSize();
        const pixels = image.toBitmap();
        const differences = Array.from({ length: size.height }, (_, row) => {
          const start = row * size.width * 4;
          return Math.abs((pixels[start + size.width * 4 - 3] ?? 0) - (pixels[start + 1] ?? 0));
        }).sort((a, b) => a - b);
        return differences[Math.floor(differences.length / 2)] ?? null;
      }, file);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
