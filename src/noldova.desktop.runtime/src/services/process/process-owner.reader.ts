/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { stat } from "node:fs/promises";
import { userInfo } from "node:os";
import path from "node:path";

import "@noldova/context.core";

import type { IWindowsPeerAddon } from "../../interfaces/i-windows-peer-addon.js";
import { Resources } from "../../resources.js";
import { SystemCommand } from "../commands/system-command.js";
import { NativeAddon } from "../native/native-addon.js";

export class ProcessOwnerReader {
  private readonly platform: string;
  private readonly command: SystemCommand;
  private readonly addon: NativeAddon<IWindowsPeerAddon>;
  private readonly processFolder: string;

  public constructor(platform: string, command: SystemCommand, addon: NativeAddon<IWindowsPeerAddon>, processFolder: string = Resources.processFolder) {
    this.platform = platform;
    this.command = command;
    this.addon = addon;
    this.processFolder = processFolder;
  }

  public static create(platform: string): ProcessOwnerReader {
    return new ProcessOwnerReader(platform, new SystemCommand(), new NativeAddon<IWindowsPeerAddon>(NativeAddon.locate(Resources.windowsAddonFile), Resources.windowsPeerFunctions));
  }

  public async isOwnAsync(processId: number): Promise<boolean> {
    if (this.platform === Resources.windowsPlatform)
      return this.isOwnOnWindows(processId);
    return await this.readUserAsync(processId) === userInfo().uid;
  }

  private async readUserAsync(processId: number): Promise<number> {
    if (this.platform === Resources.linuxPlatform)
      return (await stat(path.join(this.processFolder, String(processId)))).uid;
    return Number.parseInt(await this.command.runAsync(Resources.processStatusCommand, [...Resources.processUserArguments, String(processId)]), 10);
  }

  private isOwnOnWindows(processId: number): boolean {
    const addon = this.addon.load();
    const handle = addon.openProcess(processId, Resources.windowsQueryAccess);
    if (!Object.isBigInt(handle))
      return false;
    try {
      return addon.isSameUser(handle) === true;
    }
    finally {
      addon.closeHandle(handle);
    }
  }
}
