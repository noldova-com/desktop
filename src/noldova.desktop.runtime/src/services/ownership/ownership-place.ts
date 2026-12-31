/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { writeFile } from "node:fs/promises";

import "@noldova/context.core";

import { DataDirectoryReplacedException } from "../../exceptions/data-directory-replaced.exception.js";
import { Resources } from "../../resources.js";
import type { DataDirectory } from "../data-directory/data-directory.js";
import { FilePlace } from "../files/file-place.js";
import { FilePresence } from "../files/file-presence.js";
import { FolderCreation } from "../files/folder-creation.js";
import type { HeldOwnershipRecord } from "./held-ownership-record.js";

export class OwnershipPlace {
  private readonly dataDirectory: DataDirectory;

  public readonly folder: string | null;
  public readonly file: string | null;

  private constructor(dataDirectory: DataDirectory, folder: string | null, file: string | null) {
    this.dataDirectory = dataDirectory;
    this.folder = folder;
    this.file = file;
  }

  public static async readAsync(dataDirectory: DataDirectory): Promise<OwnershipPlace> {
    await FolderCreation.createAsync(dataDirectory.root);
    await writeFile(dataDirectory.ownershipDatabase, String.empty, { flag: Resources.exclusiveWriteFlag }).catch(() => undefined);
    return await OwnershipPlace.lookAsync(dataDirectory);
  }

  public async requireCurrentAsync(held: HeldOwnershipRecord | null = null): Promise<void> {
    if (!await this.isCurrentAsync() || await held?.isInPlaceAsync() === false)
      throw new DataDirectoryReplacedException(this.dataDirectory.root);
  }

  public async isCurrentAsync(): Promise<boolean> {
    const { folder, file } = await OwnershipPlace.lookAsync(this.dataDirectory);
    return !Object.isNull(this.file) && folder === this.folder && file === this.file;
  }

  private static async lookAsync(dataDirectory: DataDirectory): Promise<OwnershipPlace> {
    return new OwnershipPlace(dataDirectory, await FilePresence.unlessMissingAsync(FilePlace.readAsync(dataDirectory.root)),
      await FilePresence.unlessMissingAsync(FilePlace.readAsync(dataDirectory.ownershipDatabase)));
  }
}
