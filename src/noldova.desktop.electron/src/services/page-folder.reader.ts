/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Dirent } from "node:fs";
import { readdir, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";

import "@noldova/context.core";

import { PageFolder } from "../models/page-folder.js";
import { Resources } from "../resources.js";

export class PageFolderReader {
  private readonly log: (text: string) => void;

  public constructor(log: (text: string) => void) {
    this.log = log;
  }

  public async readAsync(folder: string): Promise<PageFolder> {
    try {
      const root = await realpath(folder);
      const waiting = [root];
      let fileCount = 0;
      let entryCount = 0;
      let hasFolders = false;
      for (let next = waiting.pop(); !Object.isUndefined(next); next = waiting.pop()) {
        const entries = await readdir(next, { withFileTypes: true });
        entryCount += entries.length;
        if (entryCount > Resources.pageFolderLimit)
          return new PageFolder(fileCount, hasFolders, Resources.pageFolderTooLarge);
        for (const entry of entries) {
          if (entry.isSymbolicLink() && !await PageFolderReader.staysInsideAsync(root, entry))
            return new PageFolder(fileCount, hasFolders, Resources.pageFolderLeadsOut);
          if (entry.isDirectory()) {
            hasFolders = true;
            waiting.push(join(entry.parentPath, entry.name));
          }
          else
            fileCount += 1;
        }
      }
      return new PageFolder(fileCount, hasFolders, fileCount === 0 ? Resources.pageFolderEmpty : null);
    }
    catch (error) {
      this.log(Resources.formatPageFolderNotRead(String(error)));
      return new PageFolder(0, false, Resources.pageFolderUnread);
    }
  }

  private static async staysInsideAsync(root: string, link: Dirent): Promise<boolean> {
    const place = relative(root, await realpath(join(link.parentPath, link.name)));
    return !isAbsolute(place) && place.split(sep, 1).join(String.empty) !== Resources.parentFolderName;
  }
}
