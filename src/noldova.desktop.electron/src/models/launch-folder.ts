/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject } from "@noldova/context.json";

import { Resources } from "../resources.js";

export class LaunchFolder {
  public readonly startFolder: string;

  public constructor(startFolder: string) {
    this.startFolder = startFolder;
  }

  public static read(value: unknown): string | null {
    if (!Object.isObject(value) || Array.isArray(value))
      return null;
    const folder = Resources.startFolderField in value ? value[Resources.startFolderField] : undefined;
    return Object.isString(folder) && folder.length > 0 ? folder : null;
  }

  public static filesOf(value: unknown): string[] {
    if (!Object.isObject(value) || !(Resources.filesField in value))
      return [];
    const files = value[Resources.filesField];
    return Array.isArray(files) ? files.filter(t => Object.isString(t)) : [];
  }

  public toJson(files: string[] = []): JsonObject {
    return { [Resources.startFolderField]: this.startFolder, ...files.length === 0 ? {} : { [Resources.filesField]: files } };
  }
}
