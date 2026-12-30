/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { constants } from "node:fs";
import { chmod, mkdir, open, rmdir, stat } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import type { IFolderAccess } from "../../interfaces/i-folder-access.js";
import type { IFolderHandle } from "../../interfaces/i-folder-handle.js";
import { Resources } from "../../resources.js";
import { FolderCreation } from "../files/folder-creation.js";
import { OwnershipRecordFile } from "../ownership/ownership-record-file.js";

export class PrivateFolder {
  private readonly folder: string;
  private readonly access: IFolderAccess;
  private readonly user: number | undefined;
  private readonly openFolderAsync: (folder: string) => Promise<IFolderHandle>;

  public constructor(folder: string, access: IFolderAccess, user: number | undefined = process.getuid?.(),
    openFolderAsync: (folder: string) => Promise<IFolderHandle> = t => open(t, constants.O_RDONLY | constants.O_DIRECTORY)) {
    this.folder = folder;
    this.access = access;
    this.user = user;
    this.openFolderAsync = openFolderAsync;
  }

  public async closeAsync(): Promise<string | null> {
    try {
      const made = await FolderCreation.createAsync(this.folder, Resources.privateFolderMode);
      const handle = await this.openFolderAsync(this.folder);
      try {
        if (!Object.isUndefined(made))
          await handle.chmod(Resources.privateFolderMode);
        const reason = Object.isNull(await this.explainAsync(handle)) ? null : await this.repairAsync(handle);
        return Object.isNull(reason) ? null : Resources.formatDataFolderNotClosed(this.folder, reason);
      }
      finally {
        await handle.close();
      }
    }
    catch (error) {
      return Resources.formatDataFolderNotClosed(this.folder, String(error));
    }
  }

  public async isPrivateAsync(): Promise<boolean> {
    const handle = await this.openFolderAsync(this.folder);
    try {
      return Object.isNull(await this.explainAsync(handle));
    }
    finally {
      await handle.close();
    }
  }

  public async keepsMarkAsync(): Promise<boolean> {
    const probe = path.join(this.folder, Resources.ownershipFolderName, randomUUID());
    await mkdir(probe, { mode: Resources.privateFolderMode });
    try {
      await chmod(probe, Resources.unfinishedFolderMode);
      return ((await stat(probe)).mode & Resources.allRightsMask) === Resources.unfinishedFolderMode;
    }
    finally {
      await rmdir(probe);
    }
  }

  private async explainAsync(handle: IFolderHandle): Promise<string | null> {
    const { mode, uid } = await handle.stat();
    return Resources.explainFolderRights(uid === this.user, mode & Resources.allRightsMask) ?? await this.access.explainAsync(this.folder);
  }

  private async repairAsync(handle: IFolderHandle): Promise<string | null> {
    await handle.chmod(Resources.unfinishedFolderMode);
    await new OwnershipRecordFile(this.folder).discardAsync();
    await handle.sync();
    const entries = await this.access.explainAsync(this.folder);
    if (!Object.isNull(entries))
      return entries;
    await handle.chmod(Resources.privateFolderMode);
    await handle.sync();
    return await this.explainAsync(handle);
  }
}
