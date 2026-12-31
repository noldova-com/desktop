/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { KeyFolderNotPrivateException } from "../exceptions/key-folder-not-private.exception.js";
import { Resources } from "../resources.js";

export class KeyFolderRefusal {
  public static format({ folder, reason, isOfAnotherAccount }: KeyFolderNotPrivateException): string {
    return `${Resources.keyFolderRefusalPrefix}${JSON.stringify({ [Resources.folderField]: folder, [Resources.reasonField]: reason, [Resources.isOfAnotherAccountField]: isOfAnotherAccount })}`;
  }

  public static find(text: string): KeyFolderNotPrivateException | null {
    const line = text.split(Resources.lineEnd).findLast(t => t.startsWith(Resources.keyFolderRefusalPrefix));
    if (Object.isUndefined(line))
      return null;
    try {
      const reader = JsonReader.parse(line.slice(Resources.keyFolderRefusalPrefix.length));
      return new KeyFolderNotPrivateException(reader.readString(Resources.folderField), reader.readString(Resources.reasonField), reader.readBoolean(Resources.isOfAnotherAccountField));
    }
    catch {
      return null;
    }
  }
}
