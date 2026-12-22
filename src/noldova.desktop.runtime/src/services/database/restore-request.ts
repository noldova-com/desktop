/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { RestoreUnfinishedException } from "../../exceptions/restore-unfinished.exception.js";
import { Resources } from "../../resources.js";
import { FileFlush } from "../files/file-flush.js";
import { FilePresence } from "../files/file-presence.js";
import { FileRenamer } from "../files/file-renamer.js";
import { BackupFileName } from "./backup-file-name.js";

export class RestoreRequest {
  public readonly backup: string;
  public readonly stamp: string;

  public constructor(backup: string, stamp: string) {
    this.backup = backup;
    this.stamp = stamp;
  }

  public static async readAsync(database: string): Promise<RestoreRequest | null> {
    const text = await FilePresence.unlessMissingAsync(readFile(`${database}${Resources.restoreRequestSuffix}`, Resources.utf8Encoding));
    if (Object.isNull(text))
      return null;
    const match = Resources.restoreRequestPattern.exec(text);
    if (Object.isNull(match))
      throw new RestoreUnfinishedException(database);
    return new RestoreRequest(String(match[1]), String(match[2]));
  }

  public get madeAt(): Date {
    return BackupFileName.parseStamp(String(Resources.backupStampPattern.exec(this.backup)?.[1]));
  }

  public async writeAsync(database: string): Promise<void> {
    const file = `${database}${Resources.restoreRequestSuffix}`;
    const temporary = `${file}${Resources.temporarySuffix}`;
    await rm(`${database}${Resources.restoringSuffix}`, { force: true });
    await writeFile(temporary, Resources.formatRestoreRequest(this.backup, this.stamp), { mode: Resources.privateFileMode });
    await FileFlush.flushAsync(temporary);
    await new FileRenamer().renameAsync(temporary, file);
    await FileFlush.flushFolderAsync(path.dirname(file));
  }

  public static async removeAsync(database: string): Promise<void> {
    await rm(`${database}${Resources.restoreRequestSuffix}`, { force: true });
    await FileFlush.flushFolderAsync(path.dirname(database));
  }
}
