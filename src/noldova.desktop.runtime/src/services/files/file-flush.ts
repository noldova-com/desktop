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
  public static async flushAsync(file: string): Promise<void> {
    const handle = await open(file, Resources.existingWriteFlag);
    try {
      await handle.sync();
    }
    finally {
      await handle.close();
    }
  }

  public static async flushFolderAsync(folder: string, platform: string = process.platform): Promise<void> {
    if (platform === Resources.windowsPlatform)
      return;
    const handle = await open(folder);
    try {
      await handle.sync();
    }
    finally {
      await handle.close();
    }
  }
}
