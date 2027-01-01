/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { constants } from "node:fs";
import { lstat, open } from "node:fs/promises";
import { userInfo } from "node:os";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { KeyFolderNotPrivateException } from "../../exceptions/key-folder-not-private.exception.js";
import type { IFolderAccess } from "../../interfaces/i-folder-access.js";
import type { IFolderHandle } from "../../interfaces/i-folder-handle.js";
import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";
import { SystemCommand } from "../commands/system-command.js";
import type { DataDirectory } from "../data-directory/data-directory.js";
import { FolderCreation } from "../files/folder-creation.js";
import { DiskOwners } from "./disk-owners.js";
import { FolderAccessFactory } from "./folder-access-factory.js";

export class KeyFolder {
  private readonly dataDirectory: DataDirectory;
  private readonly access: IFolderAccess;
  private readonly removeEntriesAsync: (folder: string) => Promise<unknown>;
  private readonly user: number;
  private readonly openFolderAsync: (folder: string) => Promise<IFolderHandle>;
  private readonly readOwnerAsync: (folder: string) => Promise<number>;
  private readonly disks: Pick<DiskOwners, "canChangeAsync">;
  private readonly folder: string;

  public constructor(dataDirectory: DataDirectory, access: IFolderAccess, removeEntriesAsync: (folder: string) => Promise<unknown>, user: number = userInfo().uid,
    openFolderAsync: (folder: string) => Promise<IFolderHandle> = t => open(t, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW),
    readOwnerAsync: (folder: string) => Promise<number> = t => lstat(t).then(u => u.uid), disks: Pick<DiskOwners, "canChangeAsync"> = new DiskOwners(),
    folder: string = dataDirectory.discoveryFolder) {
    this.dataDirectory = dataDirectory;
    this.access = access;
    this.removeEntriesAsync = removeEntriesAsync;
    this.user = user;
    this.openFolderAsync = openFolderAsync;
    this.readOwnerAsync = readOwnerAsync;
    this.disks = disks;
    this.folder = folder;
  }

  public static async requirePrivateAsync(dataDirectory: DataDirectory, isMade: boolean, platform: string = process.platform,
    folder: string = dataDirectory.discoveryFolder): Promise<void> {
    if (platform !== Resources.windowsPlatform)
      await KeyFolder.create(dataDirectory, platform, folder).closeAsync(isMade);
  }

  public static createRemoval(platform: string, command: SystemCommand): (folder: string) => Promise<unknown> {
    return platform === Resources.macPlatform
      ? t => command.runAsync(Resources.changeModeCommand, [Resources.removeAccessEntriesArgument, t])
      : () => Promise.resolve();
  }

  private static create(dataDirectory: DataDirectory, platform: string, folder: string): KeyFolder {
    return new KeyFolder(dataDirectory, FolderAccessFactory.create(platform), KeyFolder.createRemoval(platform, new SystemCommand()),
      undefined, undefined, undefined, undefined, folder);
  }

  public async closeAsync(isMade: boolean): Promise<void> {
    let reason: string | null;
    try {
      reason = await this.repairAsync(isMade);
    }
    catch (error) {
      if (!isMade && SystemErrorCode.is(error, Resources.missingFileCode))
        return;
      if (SystemErrorCode.isAny(error, Resources.fullDiskCodes))
        throw error;
      const refused = await this.refuseAsync(String(error), new ExceptionOptions(error));
      throw refused.isOfAnotherAccount || !await this.isMissingAsync() ? refused : error;
    }
    if (!Object.isNull(reason))
      throw await this.refuseAsync(reason);
  }

  private async refuseAsync(reason: string, options?: ExceptionOptions): Promise<KeyFolderNotPrivateException> {
    const { root } = this.dataDirectory;
    const isOwn = await this.readIsOwnAsync(this.folder);
    const isRootOwn = await this.readIsOwnAsync(root);
    const foreign = isOwn !== true && isRootOwn === false ? root : isOwn === false ? this.folder : null;
    return Object.isNull(foreign) || !await this.disks.canChangeAsync(foreign)
      ? new KeyFolderNotPrivateException(root, reason, false, options)
      : new KeyFolderNotPrivateException(foreign, reason, true, options);
  }

  private async readIsOwnAsync(folder: string): Promise<boolean | null> {
    try {
      return await this.readOwnerAsync(folder) === this.user;
    }
    catch {
      return null;
    }
  }

  private async isMissingAsync(): Promise<boolean> {
    try {
      await this.readOwnerAsync(this.folder);
      return false;
    }
    catch (error) {
      return SystemErrorCode.isAny(error, Resources.missingPathCodes);
    }
  }

  private async repairAsync(isMade: boolean): Promise<string | null> {
    const folder = this.folder;
    if (isMade)
      await FolderCreation.createAsync(folder, Resources.privateFolderMode);
    const handle = await this.openFolderAsync(folder);
    try {
      const reason = await this.explainAsync(handle, folder);
      if (Object.isNull(reason) || !await this.isOwnAsync(handle))
        return reason;
      await handle.chmod(Resources.privateFolderMode);
      const failure = await this.removeEntriesAsync(folder).then(() => null, String);
      const left = await this.explainAsync(handle, folder);
      return Object.isNull(left) || Object.isNull(failure) ? left : `${left}; ${failure}`;
    }
    finally {
      await handle.close();
    }
  }

  private async isOwnAsync(handle: IFolderHandle): Promise<boolean> {
    return Number((await handle.stat({ bigint: true })).uid) === this.user;
  }

  private async explainAsync(handle: IFolderHandle, folder: string): Promise<string | null> {
    const { mode, uid } = await handle.stat({ bigint: true });
    return Resources.explainFolderRights(Number(uid) === this.user, Number(mode) & Resources.allRightsMask) ?? await this.access.explainAsync(folder);
  }
}
