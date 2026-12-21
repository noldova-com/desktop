/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class TrashCommand {
  private static readonly FIELDS: readonly string[] = [Resources.callField, Resources.folderField, Resources.nameField];

  public readonly call: number;
  public readonly folder: string;
  public readonly name: string;

  public constructor(call: number, folder: string, name: string) {
    if (!Number.isSafeInteger(call) || call <= 0)
      throw new ArgumentException(Resources.trashCallInvalid, Resources.callField);
    if (folder.length === 0 || folder.includes(Resources.nullCharacter))
      throw new ArgumentException(Resources.trashFolderInvalid, Resources.folderField);
    if (!TrashCommand.isItemName(name))
      throw new ArgumentException(Resources.trashNameInvalid, Resources.nameField);

    this.call = call;
    this.folder = folder;
    this.name = name;
  }

  public static isItemName(name: string, platform: string | null = null): boolean {
    if (name.length === 0 || Resources.folderReferences.includes(name) || Resources.pathInNamePattern.test(name))
      return false;
    return platform !== Resources.standardPlatform || !Resources.windowsPathInNamePattern.test(name);
  }

  public static fromJson(value: unknown, path?: string): TrashCommand {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, TrashCommand.FIELDS);
    return WireContract.create(reader, () => new TrashCommand(
      reader.readInteger(Resources.callField),
      reader.readString(Resources.folderField),
      reader.readString(Resources.nameField)));
  }

  public toJson(): JsonObject {
    return {
      [Resources.callField]: this.call,
      [Resources.folderField]: this.folder,
      [Resources.nameField]: this.name
    };
  }
}
