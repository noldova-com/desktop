/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { open } from "node:fs/promises";

import "@noldova/context.core";

import { Resources } from "../../resources.js";

export class FileFlush {
  public static flushAsync(file: string): Promise<void> {
    return FileFlush.syncAsync(file, Resources.existingWriteFlag);
  }

  public static async flushFolderAsync(folder: string, platform: string = process.platform): Promise<void> {
    if (platform !== Resources.windowsPlatform)
      await FileFlush.syncAsync(folder, Resources.readFlag);
  }

  private static async syncAsync(place: string, flag: string): Promise<void> {
    const handle = await open(place, flag);
    try {
      await handle.sync();
    }
    finally {
      await handle.close();
    }
  }
}
