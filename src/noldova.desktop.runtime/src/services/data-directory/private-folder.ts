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
import { userInfo } from "node:os";
import path from "node:path";

import "@noldova/context.core";

import { DataDirectoryReplacedException } from "../../exceptions/data-directory-replaced.exception.js";
import type { IFolderAccess } from "../../interfaces/i-folder-access.js";
import type { IFolderHandle } from "../../interfaces/i-folder-handle.js";
import { Resources } from "../../resources.js";
import { FilePlace } from "../files/file-place.js";
import { FilePresence } from "../files/file-presence.js";
import { FolderCreation } from "../files/folder-creation.js";
import { OwnershipLock } from "../ownership/ownership-lock.js";
import { OwnershipPlace } from "../ownership/ownership-place.js";
import { OwnershipRecordFile } from "../ownership/ownership-record-file.js";
import { DataDirectory } from "./data-directory.js";

export class PrivateFolder {
  private readonly folder: string;
  private readonly access: IFolderAccess;
  private readonly user: number;
  private readonly openFolderAsync: (folder: string) => Promise<IFolderHandle>;
  private openedPlace: string | null = null;

  public constructor(folder: string, access: IFolderAccess, user: number = userInfo().uid,
    openFolderAsync: (folder: string) => Promise<IFolderHandle> = t => open(t, constants.O_RDONLY | constants.O_DIRECTORY)) {
    this.folder = folder;
    this.access = access;
    this.user = user;
    this.openFolderAsync = openFolderAsync;
  }

  public get place(): string | null {
    return this.openedPlace;
  }

  public async closeAsync(): Promise<string | null> {
    try {
      const made = await FolderCreation.createAsync(this.folder, Resources.privateFolderMode);
      const handle = await this.openFolderAsync(this.folder);
      try {
        this.openedPlace = FilePlace.of(await handle.stat({ bigint: true }));
        await this.requirePlaceAsync(handle);
        const reason = await this.finishAsync(handle, !Object.isUndefined(made));
        return Object.isNull(reason) ? null : Resources.formatDataFolderNotClosed(this.folder, reason);
      }
      finally {
        await handle.close();
      }
    }
    catch (error) {
      return Resources.formatDataFolderNotClosed(this.folder, DataDirectoryReplacedException.explainOther(error));
    }
  }

  public async readPrivatePlaceAsync(): Promise<string | null> {
    const handle = await this.openFolderAsync(this.folder);
    try {
      return Object.isNull(await this.explainAsync(handle)) ? FilePlace.of(await handle.stat({ bigint: true })) : null;
    }
    finally {
      await handle.close();
    }
  }

  public async keepsMarkAsync(): Promise<boolean> {
    const probe = path.join(this.folder, Resources.ownershipFolderName, Resources.formatTemporaryName(Resources.ownershipRecordFileName, randomUUID()));
    await mkdir(probe, { mode: Resources.privateFolderMode });
    try {
      await chmod(probe, Resources.unfinishedFolderMode);
      return ((await stat(probe)).mode & Resources.allRightsMask) === Resources.unfinishedFolderMode;
    }
    finally {
      await rmdir(probe);
    }
  }

  private async finishAsync(handle: IFolderHandle, isMade: boolean): Promise<string | null> {
    if (isMade)
      await handle.chmod(Resources.privateFolderMode);
    if (Object.isNull(await this.explainAsync(handle)))
      return null;
    await handle.chmod(Resources.unfinishedFolderMode);
    return await this.clearAsync(handle) ?? await this.openToOwnerAsync(handle);
  }

  private async clearAsync(handle: IFolderHandle): Promise<string | null> {
    await this.requirePlaceAsync(handle);
    const kept = await this.emptyRecordAsync(handle);
    if (!Object.isNull(kept))
      return kept;
    await handle.sync();
    return await this.explainAccessAsync(handle);
  }

  private async emptyRecordAsync(handle: IFolderHandle): Promise<string | null> {
    const records = new OwnershipRecordFile(this.folder);
    const place = FilePlace.of(await handle.stat({ bigint: true }));
    if (!await records.canNameAsync(place))
      return null;
    const dataDirectory = new DataDirectory(this.folder);
    const own = await OwnershipPlace.readAsync(dataDirectory);
    const lock = OwnershipLock.acquire(dataDirectory);
    try {
      if (own.folder !== place)
        throw new DataDirectoryReplacedException(this.folder);
      await own.requireCurrentAsync();
      await records.emptyAsync(own);
      await own.requireCurrentAsync();
      return (await records.readAsync())?.folder === place ? Resources.earlierRecordKept : null;
    }
    finally {
      lock.release();
    }
  }

  private async openToOwnerAsync(handle: IFolderHandle): Promise<string | null> {
    const failure: unknown = await this.setPrivateAsync(handle).catch((t: unknown) => t);
    if (Object.isNull(failure))
      return null;
    try {
      await handle.chmod(Resources.unfinishedFolderMode);
      await handle.sync();
    }
    catch (error) {
      return Resources.formatMarkNotRestored(DataDirectoryReplacedException.explainOther(failure), String(error));
    }
    return DataDirectoryReplacedException.explainOther(failure);
  }

  private async setPrivateAsync(handle: IFolderHandle): Promise<string | null> {
    await handle.chmod(Resources.privateFolderMode);
    await handle.sync();
    return await this.explainAsync(handle);
  }

  private async explainAsync(handle: IFolderHandle): Promise<string | null> {
    const { mode, uid } = await handle.stat({ bigint: true });
    return Resources.explainFolderRights(Number(uid) === this.user, Number(mode) & Resources.allRightsMask) ?? await this.explainAccessAsync(handle);
  }

  private async explainAccessAsync(handle: IFolderHandle): Promise<string | null> {
    await this.requirePlaceAsync(handle);
    const reason = await this.access.explainAsync(this.folder);
    await this.requirePlaceAsync(handle);
    return reason;
  }

  private async requirePlaceAsync(handle: IFolderHandle): Promise<void> {
    if (FilePlace.of(await handle.stat({ bigint: true })) !== await FilePresence.unlessMissingAsync(FilePlace.readAsync(this.folder)))
      throw new DataDirectoryReplacedException(this.folder);
  }
}
