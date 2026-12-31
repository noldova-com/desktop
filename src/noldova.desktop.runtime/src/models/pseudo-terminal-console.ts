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

import { RuntimeException } from "../exceptions/runtime.exception.js";
import type { IPseudoTerminalHandle } from "../interfaces/i-pseudo-terminal-handle.js";
import type { IPseudoTerminalLibrary } from "../interfaces/i-pseudo-terminal-library.js";
import type { IPseudoTerminalOptions } from "../interfaces/i-pseudo-terminal-options.js";
import { Resources } from "../resources.js";
import { NativeAddon } from "../services/native/native-addon.js";
import { PackagedPath } from "./packaged-path.js";

export class PseudoTerminalConsole {
  private static checkedHelper: string | null = null;
  private static readonly waiting: WeakMap<IPseudoTerminalHandle, () => void> = new WeakMap();
  private readonly handle: IPseudoTerminalHandle;
  private readonly isWindows: boolean;
  private isClosed: boolean = false;

  public constructor(handle: IPseudoTerminalHandle, platform: string) {
    this.handle = handle;
    this.isWindows = platform === Resources.windowsPlatform;
  }

  public static spawn(library: IPseudoTerminalLibrary, file: string, args: string[] | string, options: IPseudoTerminalOptions,
    platform: string, report: (text: string) => void): IPseudoTerminalHandle {
    if (platform !== Resources.macPlatform || !Array.isArray(args))
      return library.spawn(file, args, options);
    const helper = PackagedPath.unpacked(NativeAddon.locate(Resources.terminalStartProgram));
    let folder: string | undefined;
    try {
      accessSync(helper, constants.X_OK);
      // node-pty can return a handle even when exec fails in its child.
      // Check each installed copy once, before handing it a real command.
      const status = statSync(helper, { bigint: true });
      const identity = `${helper} ${status.ino} ${status.ctimeNs}`;
      if (identity !== PseudoTerminalConsole.checkedHelper) {
        const check = spawnSync(helper, [], { stdio: "ignore", timeout: Resources.terminalStartCheckMilliseconds, killSignal: "SIGKILL" });
        if (check.status !== Resources.terminalStartCheckExit)
          throw new RuntimeException(Resources.terminalStartUnavailable);
        PseudoTerminalConsole.checkedHelper = identity;
      }
      const gate = mkdtempSync(path.join(tmpdir(), Resources.terminalStartPrefix));
      folder = gate;
      const handle = library.spawn(helper, [String(process.pid), gate, file, ...args], options);
      PseudoTerminalConsole.waiting.set(handle, () => PseudoTerminalConsole.release(gate, report));
      return handle;
    }
    catch {
      if (!Object.isUndefined(folder))
        PseudoTerminalConsole.release(folder, report);
      report(Resources.terminalStartUnavailable);
      return library.spawn(file, args, options);
    }
  }

  public static keepOutputUntilExit(handle: IPseudoTerminalHandle, platform: string, exited: Promise<unknown>): void {
    try {
      PseudoTerminalConsole.holdDevice(handle, platform, exited);
    }
    finally {
      PseudoTerminalConsole.waiting.get(handle)?.();
      PseudoTerminalConsole.waiting.delete(handle);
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

  public close(): void {
    if (this.isClosed)
      return;
    this.isClosed = true;
    this.handle.kill();
  }

  public async stopOutputWorkerAsync(): Promise<void> {
    const handle = this.handle;
    if (!this.isWindows && !(Resources.pseudoTerminalAgent in handle))
      return;
    const agent: unknown = Resources.pseudoTerminalAgent in handle ? handle[Resources.pseudoTerminalAgent] : undefined;
    const output: unknown = Object.isObject(agent) && Resources.pseudoTerminalOutputWorker in agent ? agent[Resources.pseudoTerminalOutputWorker] : undefined;
    const worker: unknown = Object.isObject(output) && Resources.pseudoTerminalWorker in output ? output[Resources.pseudoTerminalWorker] : undefined;
    const stop: unknown = Object.isObject(worker) && Resources.pseudoTerminalWorkerStop in worker ? worker[Resources.pseudoTerminalWorkerStop] : undefined;
    if (!PseudoTerminalConsole.isStop(stop))
      throw new RuntimeException(Resources.formatPseudoTerminalMemberMissing(
        Resources.pseudoTerminalAgent, Resources.pseudoTerminalOutputWorker, Resources.pseudoTerminalWorker, Resources.pseudoTerminalWorkerStop));
    await stop.call(worker);
  }

  private static isStop(value: unknown): value is () => unknown {
    return Object.isFunction(value);
  }
}
