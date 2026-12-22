/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile } from "node:fs/promises";

import "@noldova/context.core";

import { Resources } from "../../resources.ts";

export class LinuxLibrary {
  public static async readAsync(platform: string, script: string = Resources.linuxLoaderScript): Promise<string> {
    if (platform !== Resources.lockfileLinuxPlatform)
      return String.empty;
    try {
      return (await readFile(script, Resources.textEncoding)).includes(Resources.lockfileMuslLibrary) ? Resources.lockfileMuslLibrary : Resources.lockfileLinuxLibrary;
    }
    catch {
      return Resources.lockfileLinuxLibrary;
    }
  }
}
