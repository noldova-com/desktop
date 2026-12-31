/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { chmod } from "node:fs/promises";
import { userInfo } from "node:os";

import "@noldova/context.core";

import { FolderNotPrivateException } from "../../exceptions/folder-not-private.exception.js";
import type { IFolderProtector } from "../../interfaces/i-folder-protector.js";
import type { IPosixProcessAddon } from "../../interfaces/i-posix-process-addon.js";
import { Resources } from "../../resources.js";
import type { SystemCommand } from "../commands/system-command.js";
import type { NativeAddon } from "../native/native-addon.js";
import { MacFolderAccess } from "./mac-folder-access.js";

export class MacFolderProtector implements IFolderProtector {
  private readonly access: MacFolderAccess;

  public constructor(command: SystemCommand, addon: NativeAddon<IPosixProcessAddon>, user: string = userInfo().username) {
    this.access = new MacFolderAccess(command, addon, user);
  }

  public async protectAsync(folder: string): Promise<void> {
    const ignored = this.access.explainVolume(folder);
    if (!Object.isNull(ignored))
      throw new FolderNotPrivateException(folder, ignored);
    await chmod(folder, Resources.privateFolderMode);
    const listing = await this.access.listAsync(folder);
    if (!Resources.macPrivateModePattern.test(listing) || !this.access.isOwnersAlone(listing))
      throw new FolderNotPrivateException(folder, listing.trim());
  }
}
