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

export interface IFollowingKeys {
  readonly file: string;
  readonly keys: string;
}

export class SystemKeyboard {
  private static readonly TIMEOUT: number = 90_000;
  private static readonly WINDOWS: string = [
    "$member = '[DllImport(\"user32.dll\")] public static extern void keybd_event(byte key, byte scan, uint flags, System.UIntPtr extra);'",
    "$keyboard = Add-Type -Namespace Noldova -Name Keys -MemberDefinition $member -PassThru",
    "$codes = @{ Control = 0x11; Shift = 0x10; Alt = 0x12; Tab = 0x09 }",
    "function Press($text) {",
    "  $keys = @($text.Split('+') | ForEach-Object { if ($codes.ContainsKey($_)) { [byte]$codes[$_] } else { [byte][char]$_.ToUpper() } })",
    "  foreach ($key in $keys) { $keyboard::keybd_event($key, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 20 }",
    "  [array]::Reverse($keys)",
    "  foreach ($key in $keys) { $keyboard::keybd_event($key, 0, 2, [UIntPtr]::Zero); Start-Sleep -Milliseconds 20 }",
    "}"
  ].join("\n");
  private static readonly MAC: string = `
    ObjC.import("CoreGraphics");
    function run([first, file, next]) {
      press(first);
      if (file === undefined)
        return;
      while (!$.NSFileManager.defaultManager.fileExistsAtPath(file))
        delay(0.005);
      press(next);
    }
    function press(keys) {
      const flags = { Control: 0x40000, Shift: 0x20000, Alt: 0x80000, Meta: 0x100000 };
      const codes = { Tab: 48, a: 0, b: 11, c: 8, d: 2, e: 14, f: 3, g: 5, h: 4, p: 35 };
      const holders = { Control: 59, Shift: 56, Alt: 58, Meta: 55 };
      const names = keys.split("+");
      const held = names.slice(0, -1).reduce((all, name) => all | flags[name], 0);
      for (const isDown of [true, false]) {
        const event = $.CGEventCreateKeyboardEvent($(), codes[names.at(-1)], isDown);
        $.CGEventSetFlags(event, held);
        $.CGEventPost(0, event);
        delay(0.02);
      }
      for (const name of names.slice(0, -1)) {
        const release = $.CGEventCreateKeyboardEvent($(), holders[name], false);
        $.CGEventSetFlags(release, 0);
        $.CGEventPost(0, release);
        delay(0.02);
      }
    }`;
  private static readonly LINUX: string = [
    "import ctypes, os, sys, time",
    "x11 = ctypes.CDLL('libX11.so.6')",
    "xtest = ctypes.CDLL('libXtst.so.6')",
    "x11.XOpenDisplay.restype = ctypes.c_void_p",
    "x11.XStringToKeysym.restype = ctypes.c_ulong",
    "display = ctypes.c_void_p(x11.XOpenDisplay(None))",
    "names = {'Control': 'Control_L', 'Shift': 'Shift_L', 'Alt': 'Alt_L'}",
    "def press(text):",
    "    codes = [x11.XKeysymToKeycode(display, ctypes.c_ulong(x11.XStringToKeysym(names.get(t, t).encode()))) for t in text.split('+')]",
    "    for is_down, keys in ((1, codes), (0, codes[::-1])):",
    "        for key in keys:",
    "            xtest.XTestFakeKeyEvent(display, key, is_down, 0)",
    "            x11.XSync(display, 0)",
    "            time.sleep(0.02)",
    "press(sys.argv[1])",
    "if len(sys.argv) > 2:",
    "    while not os.path.exists(sys.argv[2]):",
    "        time.sleep(0.005)",
    "    press(sys.argv[3])"
  ].join("\n");

  private constructor() {
  }

  public static async pressAsync(keys: string, following: IFollowingKeys | null = null): Promise<void> {
    const run = promisify(execFile);
    const options = { timeout: SystemKeyboard.TIMEOUT };
    const values = Object.isNull(following) ? [keys] : [keys, following.file, following.keys];
    if (process.platform === "win32")
      await run("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `$ErrorActionPreference = 'Stop'; ${SystemKeyboard.WINDOWS}; Press '${keys}'${Object.isNull(following) ? String.empty : `; while (-not (Test-Path -LiteralPath '${following.file.replaceAll("'", "''")}')) { Start-Sleep -Milliseconds 5 }; Press '${following.keys}'`}`], options);
    else if (process.platform === "darwin")
      await run("/usr/bin/osascript", ["-l", "JavaScript", "-e", SystemKeyboard.MAC, ...values], options);
    else
      await run("python3", ["-c", SystemKeyboard.LINUX, ...values], options);
  }
}
