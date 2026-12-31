/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { lstat, readdir, stat } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { FilePresence } from "./file-presence.js";

export class FilePlace {
  public static async readAsync(file: string): Promise<string> {
    return FilePlace.of(await stat(file, { bigint: true }));
  }

  public static async readEntryAsync(file: string): Promise<string | null> {
    const entry = await FilePresence.unlessMissingAsync(lstat(file, { bigint: true }));
    return Object.isNull(entry) ? null : FilePlace.of(entry);
  }

  public static async findSpellingAsync(folder: string, name: string): Promise<string> {
    const place = await FilePlace.readEntryAsync(path.join(folder, name));
    const spellings = (await readdir(folder)).filter(t => t.toLowerCase() === name).sort().reverse();
    for (const spelling of spellings) {
      if (await FilePlace.readEntryAsync(path.join(folder, spelling)) === place)
        return spelling;
    }
    return name;
  }

  public static of(place: { readonly dev: bigint; readonly ino: bigint }): string {
    return [place.dev, place.ino].join(Resources.senderSeparator);
  }
}
