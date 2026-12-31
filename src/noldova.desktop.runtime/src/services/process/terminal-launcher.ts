/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawnSync } from "node:child_process";
import { accessSync, close, constants, mkdtempSync, openSync, rmdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import "@noldova/context.core";

import { RuntimeException } from "../../exceptions/runtime.exception.js";
import type { IPseudoTerminalHandle } from "../../interfaces/i-pseudo-terminal-handle.js";
import type { IPseudoTerminalLibrary } from "../../interfaces/i-pseudo-terminal-library.js";
import type { IPseudoTerminalOptions } from "../../interfaces/i-pseudo-terminal-options.js";
import { Resources } from "../../resources.js";
import { NativeAddon } from "../native/native-addon.js";
import { PackagedPath } from "../../models/packaged-path.js";

export class TerminalLauncher {
  private static checkedHelper: string | null = null;
  private static readonly waiting: WeakMap<IPseudoTerminalHandle, () => void> = new WeakMap();

  public static spawn(library: IPseudoTerminalLibrary, file: string, args: string[] | string, options: IPseudoTerminalOptions,
    platform: string, report: (text: string) => void, checkLimit: number = Resources.terminalStartCheckMilliseconds,
    waitLimit: number = Resources.terminalStartWaitMilliseconds): IPseudoTerminalHandle {
    if (platform !== Resources.macPlatform || !Array.isArray(args))
      return library.spawn(file, args, options);
    const helper = PackagedPath.unpacked(NativeAddon.locate(Resources.terminalStartProgram));
    let folder: string | undefined;
    try {
      accessSync(helper, constants.X_OK);
      const status = statSync(helper, { bigint: true });
      const identity = `${helper} ${status.ino} ${status.ctimeNs}`;
      if (identity !== TerminalLauncher.checkedHelper) {
        const check = spawnSync(helper, [], { stdio: "ignore", timeout: checkLimit, killSignal: "SIGKILL" });
        if (check.status !== Resources.terminalStartCheckExit)
          throw new RuntimeException(Resources.terminalStartUnavailable);
        TerminalLauncher.checkedHelper = identity;
      }
      const gate = mkdtempSync(path.join(tmpdir(), Resources.terminalStartPrefix));
      folder = gate;
      const handle = library.spawn(helper, [String(process.pid), gate, String(waitLimit), file, ...args], options);
      TerminalLauncher.waiting.set(handle, () => TerminalLauncher.release(gate, report));
      return handle;
    }
    catch {
      if (!Object.isUndefined(folder))
        TerminalLauncher.release(folder, report);
      report(Resources.terminalStartUnavailable);
      return library.spawn(file, args, options);
    }
  }

  public static keepOutputUntilExit(handle: IPseudoTerminalHandle, platform: string, exited: Promise<unknown>): void {
    try {
      TerminalLauncher.holdDevice(handle, platform, exited);
    }
    finally {
      TerminalLauncher.waiting.get(handle)?.();
      TerminalLauncher.waiting.delete(handle);
    }
  }

  private static release(folder: string, report: (text: string) => void): void {
    try {
      rmdirSync(folder);
    }
    catch {
      report(Resources.terminalStartExpired);
    }
  }

  private static holdDevice(handle: IPseudoTerminalHandle, platform: string, exited: Promise<unknown>): void {
    if (platform !== Resources.macPlatform || !(Resources.pseudoTerminalDevice in handle))
      return;
    const device = handle[Resources.pseudoTerminalDevice];
    if (!Object.isString(device) || !Resources.macTerminalDevicePattern.test(device))
      return;
    let descriptor: number;
    try {
      descriptor = openSync(device, constants.O_RDONLY | constants.O_NOCTTY | constants.O_NONBLOCK | constants.O_NOFOLLOW);
    }
    catch {
      return;
    }
    void exited.then(() => close(descriptor, () => undefined));
  }
}
