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

import type { MainProcessFixture } from "./main-process.fixture.ts";

export class BackdropFixture {
  private static readonly PROGRAM: string = "/usr/sbin/screencapture";
  private static readonly REACH: number = 12;
  private static readonly HEIGHT: number = 40;

  public static async showAsync(mainProcess: MainProcessFixture): Promise<void> {
    await mainProcess.application.evaluate(({ BrowserWindow }) => {
      const [window] = BrowserWindow.getAllWindows();
      if (window === undefined)
        throw new Error("The app has no window.");
      const { x, y, width, height } = window.getBounds();
      const half = Math.round(width / 2);
      for (const [left, across, backgroundColor] of [[x, half, "#000000"], [x + half, width - half, "#FFFFFF"]] as const)
        new BrowserWindow({ x: left, y, width: across, height, backgroundColor, frame: false, hasShadow: false, roundedCorners: false, focusable: false, show: false }).showInactive();
      window.moveTop();
    });
  }

  public static async readContrastAsync(mainProcess: MainProcessFixture): Promise<number> {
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
        return differences[Math.floor(differences.length / 2)] ?? -1;
      }, file);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
