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
    "  if ($kind -eq 'secondaryDown') { $mouse::mouse_event(8, 0, 0, 0, [UIntPtr]::Zero) }",
    "  if ($kind -eq 'secondaryUp') { $mouse::mouse_event(16, 0, 0, 0, [UIntPtr]::Zero) }",
    "  if ($kind -eq 'up') { $mouse::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero) }",
    "  Start-Sleep -Milliseconds 50",
    "}"
  ].join("\n");
  private static readonly WINDOWS_TOUCH: string = [
    "param([int]$x, [int]$y)",
    "Add-Type -TypeDefinition 'using System; using System.ComponentModel; using System.Runtime.InteropServices;",
    "[StructLayout(LayoutKind.Sequential)] public struct Pointer {",
    "  public uint Type; public uint Id; public uint Frame; public uint Flags; public IntPtr Device; public IntPtr Window;",
    "  public int X; public int Y; public int FineX; public int FineY; public int RawX; public int RawY; public int FineRawX; public int FineRawY;",
    "  public uint Time; public uint History; public int Data; public uint Keys; public ulong Count; public uint Button; }",
    "[StructLayout(LayoutKind.Sequential)] public struct Contact {",
    "  public Pointer Pointer; public uint Flags; public uint Mask; public int Left; public int Top; public int Right; public int Bottom;",
    "  public int RawLeft; public int RawTop; public int RawRight; public int RawBottom; public uint Orientation; public uint Pressure; }",
    "public static class Finger {",
    "  [DllImport(\"user32.dll\")] public static extern bool SetProcessDPIAware();",
    "  [DllImport(\"user32.dll\", SetLastError = true)] static extern bool InitializeTouchInjection(uint count, uint feedback);",
    "  [DllImport(\"user32.dll\", SetLastError = true)] static extern bool InjectTouchInput(uint count, ref Contact contact);",
    "  static void Check(bool isDone) { if (!isDone) throw new Win32Exception(Marshal.GetLastWin32Error()); }",
    "  public static void Start() { SetProcessDPIAware(); Check(InitializeTouchInjection(1, 3)); }",
    "  public static void Send(int x, int y, uint flags) {",
    "    var contact = new Contact { Mask = 7, Orientation = 90, Pressure = 512, Left = x - 2, Top = y - 2, Right = x + 2, Bottom = y + 2 };",
    "    contact.Pointer.Type = 2; contact.Pointer.Flags = flags; contact.Pointer.X = x; contact.Pointer.Y = y;",
    "    Check(InjectTouchInput(1, ref contact)); } }'",
    "[Finger]::Start()",
    "[Finger]::Send($x, $y, 0x10006)",
    "Start-Sleep -Milliseconds 50",
    "[Finger]::Send($x, $y, 0x40000)"
  ].join("\n");
  private static readonly WINDOWS_KEY_DOWN: string = [
    "$member = '[DllImport(\"user32.dll\")] public static extern void keybd_event(byte key, byte scan, uint flags, System.UIntPtr extra);'",
    "$keyboard = Add-Type -Namespace Noldova -Name Keyboard -MemberDefinition $member -PassThru",
    "$keyboard::keybd_event(0x5B, 0, 1, [UIntPtr]::Zero)",
    "$keyboard::keybd_event(0x28, 0, 1, [UIntPtr]::Zero)",
    "$keyboard::keybd_event(0x28, 0, 3, [UIntPtr]::Zero)",
    "$keyboard::keybd_event(0x5B, 0, 3, [UIntPtr]::Zero)"
  ].join("\n");
  private static readonly WINDOWS_PART: string = [
    "param([long]$window, [int]$x, [int]$y)",
    "$member = '[DllImport(\"user32.dll\")] public static extern bool SetProcessDPIAware();",
    "[DllImport(\"user32.dll\")] public static extern int SendMessage(System.IntPtr window, uint message, System.IntPtr none, System.IntPtr place);'",
    "$hit = Add-Type -Namespace Noldova -Name Hit -MemberDefinition $member -PassThru",
    "[void]$hit::SetProcessDPIAware()",
    "$hit::SendMessage([IntPtr]$window, 0x84, [IntPtr]::Zero, [IntPtr](($y -shl 16) -bor ($x -band 0xFFFF)))"
  ].join("\n");
  private static readonly MAC: string = `
    ObjC.import("CoreGraphics");
    function run([steps]) {
      let isDown = false;
      for (const step of steps.split(" ")) {
        const [kind, x, y, count] = step.split(",");
        const secondary = ["secondaryDown", "secondaryUp"].indexOf(kind);
        const type = secondary >= 0 ? 3 + secondary : kind === "down" ? 1 : kind === "up" ? 2 : isDown ? 6 : 5;
        const event = $.CGEventCreateMouseEvent($(), type, $.CGPointMake(Number(x), Number(y)), secondary >= 0 ? 1 : 0);
        $.CGEventSetIntegerValueField(event, 1, Number(count));
        $.CGEventSetFlags(event, 0);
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
    "        xtest.XTestFakeButtonEvent(display, 3 if kind.startswith('secondary') else 1, int(kind in ('down', 'secondaryDown')), 0)",
    "    x11.XSync(display, 0)",
    "    time.sleep(0.05)"
  ].join("\n");

  private readonly mainProcess: MainProcessFixture;
  private start: IPoint | null = null;

  public constructor(mainProcess: MainProcessFixture) {
    this.mainProcess = mainProcess;
  }

  public static async visitAsync(at: string, back: string): Promise<void> {
    await SystemMouse.sendAsync([`move,${at},0`, `down,${at},1`, `up,${at},1`, `move,${back},0`]);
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

  public async pressSecondaryAsync(at: IPoint): Promise<void> {
    const { x, y } = await this.onScreenAsync(at);
    await SystemMouse.sendAsync([`move,${x},${y},0`, `secondaryDown,${x},${y},1`, `secondaryUp,${x},${y},1`]);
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

  public async tapOnWindowsAsync(at: IPoint): Promise<void> {
    const { x, y } = await this.onScreenAsync(at);
    await SystemMouse.runOnWindowsAsync(SystemMouse.WINDOWS_TOUCH, `${x} ${y}`);
  }

  public async pressWindowsKeyAndDownAsync(): Promise<void> {
    await this.onScreenAsync({ x: 0, y: 0 });
    await SystemMouse.runOnWindowsAsync(SystemMouse.WINDOWS_KEY_DOWN, String.empty);
  }

  public async readWindowsPartAsync(at: IPoint): Promise<number> {
    const { x, y } = await this.onScreenAsync(at);
    const handle = await this.mainProcess.application.evaluate(({ BrowserWindow }) =>
      String(BrowserWindow.getAllWindows()[0]?.getNativeWindowHandle().readBigInt64LE() ?? 0n));
    return Number(await SystemMouse.runOnWindowsAsync(SystemMouse.WINDOWS_PART, `${handle} ${x} ${y}`));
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

  private static async runOnWindowsAsync(script: string, values: string): Promise<string> {
    const { stdout } = await promisify(execFile)("powershell.exe",
      ["-NoProfile", "-NonInteractive", "-Command", `$ErrorActionPreference = 'Stop'; & { ${script} } ${values}`], { timeout: SystemMouse.TIMEOUT });
    return stdout.trim();
  }

  private static async sendAsync(steps: readonly string[]): Promise<void> {
    const list = steps.join(" ");
    const run = promisify(execFile);
    if (process.platform === "win32")
      await SystemMouse.runOnWindowsAsync(SystemMouse.WINDOWS, `'${list}'`);
    else if (process.platform === "darwin")
      await run("/usr/bin/osascript", ["-l", "JavaScript", "-e", SystemMouse.MAC, list], { timeout: SystemMouse.TIMEOUT });
    else
      await run("python3", ["-c", SystemMouse.LINUX, list], { timeout: SystemMouse.TIMEOUT });
  }
}
