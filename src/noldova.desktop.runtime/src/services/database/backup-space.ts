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
    const used = await BackupSpace.measureAsync(file) + await BackupSpace.measureAsync(`${file}${Resources.writeAheadLogSuffix}`);
    const needed = Math.ceil(used * Resources.backupSpaceMargin);
    const status = await statfs(folder);
    const free = status.bavail * status.bsize;
    if (free < needed)
      throw new BackupSpaceException(file, folder, needed, free);
  }

  private static async measureAsync(file: string): Promise<number> {
    return (await FilePresence.unlessMissingAsync(stat(file)))?.size ?? 0;
  }
}
