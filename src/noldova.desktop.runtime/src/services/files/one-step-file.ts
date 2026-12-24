/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { link, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { Resources } from "../../resources.js";
import { FileFlush } from "./file-flush.js";
import { HeldFileRetry } from "./held-file-retry.js";

export class OneStepFile {
  public static createAsync(file: string, text: string): Promise<void> {
    return OneStepFile.putAsync(file, text, t => link(t, file));
  }

  public static replaceAsync(file: string, text: string): Promise<void> {
    return OneStepFile.putAsync(file, text, t => rename(t, file));
  }

  private static async putAsync(file: string, text: string, placeAsync: (temporary: string) => Promise<void>): Promise<void> {
    const temporary = Resources.formatTemporaryName(file, randomUUID());
    try {
      await writeFile(temporary, text, { flag: Resources.exclusiveWriteFlag, mode: Resources.privateFileMode });
      await FileFlush.flushAsync(temporary);
      await HeldFileRetry.runAsync(() => placeAsync(temporary));
    }
    finally {
      await rm(temporary, { force: true });
    }
    await FileFlush.flushFolderAsync(path.dirname(file));
  }
}
