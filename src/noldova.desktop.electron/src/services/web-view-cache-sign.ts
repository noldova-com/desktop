/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { open, readFile } from "node:fs/promises";
import { join } from "node:path";

import "@noldova/context.core";
import { FolderCreation } from "@noldova/desktop.runtime";

import { Resources } from "../resources.js";

export class WebViewCacheSign {
  private readonly folder: string;

  public constructor(folder: string) {
    this.folder = folder;
  }

  public async takeAsync(): Promise<boolean> {
    const text = await readFile(this.file, Resources.textEncoding).catch(() => String.empty);
    await FolderCreation.createAsync(this.folder);
    await this.saveAsync(Resources.cacheInUse);
    return text === Resources.cacheEndedCleanly;
  }

  public writeAsync(): Promise<void> {
    return this.saveAsync(Resources.cacheEndedCleanly);
  }

  private get file(): string {
    return join(this.folder, Resources.webViewCacheFile);
  }

  private async saveAsync(text: string): Promise<void> {
    const file = await open(this.file, Resources.replaceFileFlag, Resources.stagedFileMode);
    try {
      await file.writeFile(text);
      await file.sync();
    }
    finally {
      await file.close();
    }
  }
}
