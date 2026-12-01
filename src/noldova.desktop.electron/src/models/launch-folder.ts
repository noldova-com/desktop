/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { JsonException, type JsonObject, JsonReader } from "@noldova/context.json";

import { Resources } from "../resources.js";

export class LaunchFolder {
  public readonly startFolder: string;

  public constructor(startFolder: string) {
    this.startFolder = startFolder;
  }

  public static read(value: unknown): string | null {
    if (!Object.isObject(value) || Array.isArray(value))
      return null;
    try {
      const folder = JsonReader.fromValue(value).readString(Resources.startFolderField);
      return folder.length === 0 ? null : folder;
    }
    catch (error) {
      if (!(error instanceof JsonException))
        throw error;
      return null;
    }
  }

  public toJson(): JsonObject {
    return { [Resources.startFolderField]: this.startFolder };
  }
}
