/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";

import "@noldova/context.core";
import { expect } from "@playwright/test";

import type { MainProcessFixture } from "./main-process.fixture.ts";
import type { IPoint } from "./off-cursor-placement.ts";

export class SystemMouse {
  private static readonly TIMEOUT: number = 30_000;
  private static readonly WINDOWS: string = [
    "param([string]$steps)",
    "$members = '[DllImport(\"user32.dll\")] public static extern bool SetProcessDPIAware();",
    "[DllImport(\"user32.dll\")] public static extern bool SetCursorPos(int x, int y);",
    "[DllImport(\"user32.dll\")] public static extern void mouse_event(uint flags, uint x, uint y, uint data, System.UIntPtr extra);'",
    "$mouse = Add-Type -Namespace Noldova -Name Mouse -MemberDefinition $members -PassThru",
    "[void]$mouse::SetProcessDPIAware()",
    "foreach ($step in $steps.Split(' ')) {",
    "  $kind, $x, $y, $count = $step.Split(',')",
    "  if ($kind -eq 'move') { [void]$mouse::SetCursorPos([int]$x, [int]$y); $mouse::mouse_event(1, 0, 0, 0, [UIntPtr]::Zero) }",
    "  if ($kind -eq 'down') { $mouse::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero) }",
    "  if ($kind -eq 'up') { $mouse::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero) }",
    "  Start-Sleep -Milliseconds 50",
    "}"
  ].join("\n");
  private static readonly MAC: string = `
    ObjC.import("CoreGraphics");
    function run([steps]) {
      let isDown = false;
      for (const step of steps.split(" ")) {
        const [kind, x, y, count] = step.split(",");
        const type = kind === "down" ? 1 : kind === "up" ? 2 : isDown ? 6 : 5;
        const event = $.CGEventCreateMouseEvent($(), type, $.CGPointMake(Number(x), Number(y)), 0);
        $.CGEventSetIntegerValueField(event, 1, Number(count));
        $.CGEventPost(0, event);
        isDown = kind === "down" || (kind === "move" && isDown);
        delay(0.05);
      }
    }`;
  private static readonly LINUX: string = [
    "import ctypes, sys, time",
    "x11 = ctypes.CDLL('libX11.so.6')",
    "xtest = ctypes.CDLL('libXtst.so.6')",
    "x11.XOpenDisplay.restype = ctypes.c_void_p",
    "display = ctypes.c_void_p(x11.XOpenDisplay(None))",
    "for step in sys.argv[1].split(' '):",
    "    kind, x, y, count = step.split(',')",
    "    if kind == 'move':",
    "        xtest.XTestFakeMotionEvent(display, -1, int(x), int(y), 0)",
    "    else:",
    "        xtest.XTestFakeButtonEvent(display, 1, int(kind == 'down'), 0)",
    "    x11.XSync(display, 0)",
    "    time.sleep(0.05)"
  ].join("\n");

  private readonly mainProcess: MainProcessFixture;
  private start: IPoint | null = null;

  public constructor(mainProcess: MainProcessFixture) {
    this.mainProcess = mainProcess;
  }

  public async borrowAsync(): Promise<void> {
    this.start = await this.readPlaceAsync();
    await this.moveAsync({ x: -20, y: -20 });
  }

  public async giveBackAsync(): Promise<void> {
    const start = this.start;
    if (Object.isNull(start))
      return;
    await SystemMouse.sendAsync([`move,${start.x},${start.y},0`]);
    await expect.poll(async () => {
      const { x, y } = await this.readPlaceAsync();
      return Math.max(Math.abs(x - start.x), Math.abs(y - start.y));
    }).toBeLessThanOrEqual(2);
  }

  public async moveAsync(at: IPoint): Promise<void> {
    const { x, y } = await this.onScreenAsync(at);
    await SystemMouse.sendAsync([`move,${x},${y},0`]);
  }

  public async pressAsync(at: IPoint): Promise<void> {
    const { x, y } = await this.onScreenAsync(at);
    await SystemMouse.sendAsync([`move,${x},${y},0`, `down,${x},${y},1`, `up,${x},${y},1`]);
  }

  public async pressTwiceAsync(at: IPoint): Promise<void> {
    const { x, y } = await this.onScreenAsync(at);
    await SystemMouse.sendAsync([`move,${x},${y},0`, `down,${x},${y},1`, `up,${x},${y},1`, `down,${x},${y},2`, `up,${x},${y},2`]);
  }

  public async dragAsync(from: IPoint, by: IPoint): Promise<void> {
    const start = await this.onScreenAsync(from);
    const end = await this.onScreenAsync({ x: from.x + by.x, y: from.y + by.y });
    const moves = [0.1, 0.25, 0.5, 0.75, 1, 1].map(t => `move,${Math.round(start.x + (end.x - start.x) * t)},${Math.round(start.y + (end.y - start.y) * t)},1`);
    await SystemMouse.sendAsync([`move,${start.x},${start.y},0`, `down,${start.x},${start.y},1`, ...moves, `up,${end.x},${end.y},1`]);
  }

  private readPlaceAsync(): Promise<IPoint> {
    return this.mainProcess.application.evaluate(({ screen }) => {
      const place = screen.getCursorScreenPoint();
      const pixel = process.platform === "darwin" ? place : screen.dipToScreenPoint(place);
      return { x: Math.round(pixel.x), y: Math.round(pixel.y) };
    });
  }

  private onScreenAsync(at: IPoint): Promise<IPoint> {
    return this.mainProcess.application.evaluate(({ app, BrowserWindow, screen }, point) => {
      const [window] = BrowserWindow.getAllWindows();
      app.focus({ steal: true });
      window?.moveTop();
      window?.focus();
      const { x, y } = window?.getContentBounds() ?? { x: 0, y: 0 };
      const place = { x: x + point.x, y: y + point.y };
      const pixel = process.platform === "darwin" ? place : screen.dipToScreenPoint(place);
      return { x: Math.round(pixel.x), y: Math.round(pixel.y) };
    }, { x: at.x, y: at.y });
  }

  private static async sendAsync(steps: readonly string[]): Promise<void> {
    const list = steps.join(" ");
    const run = promisify(execFile);
    if (process.platform === "win32")
      await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `& { ${SystemMouse.WINDOWS} } '${list}'`], { timeout: SystemMouse.TIMEOUT });
    else if (process.platform === "darwin")
      await run("/usr/bin/osascript", ["-l", "JavaScript", "-e", SystemMouse.MAC, list], { timeout: SystemMouse.TIMEOUT });
    else
      await run("python3", ["-c", SystemMouse.LINUX, list], { timeout: SystemMouse.TIMEOUT });
  }
}
