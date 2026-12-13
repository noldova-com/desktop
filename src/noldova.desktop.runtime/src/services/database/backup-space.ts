/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { stat, statfs } from "node:fs/promises";

import "@noldova/context.core";

import { BackupSpaceException } from "../../exceptions/backup-space.exception.js";
import { Resources } from "../../resources.js";
import { FilePresence } from "../files/file-presence.js";

export class BackupSpace {
  public static async requireAsync(file: string | null, folder: string): Promise<void> {
    if (Object.isNull(file))
      return;
    const needed = await BackupSpace.measureNeededAsync(file);
    const free = await BackupSpace.measureFreeAsync(folder);
    if (free < needed)
      throw new BackupSpaceException(file, folder, needed, free);
  }

  public static async measureNeededAsync(file: string): Promise<number> {
    const used = await BackupSpace.measureAsync(file) + await BackupSpace.measureAsync(`${file}${Resources.writeAheadLogSuffix}`);
    return Math.ceil(used * Resources.backupSpaceMargin);
  }

  public static async measureFreeAsync(folder: string): Promise<number> {
    const status = await statfs(folder);
    return status.bavail * status.bsize;
  }

  private static async measureAsync(file: string): Promise<number> {
    return (await FilePresence.unlessMissingAsync(stat(file)))?.size ?? 0;
  }
}
