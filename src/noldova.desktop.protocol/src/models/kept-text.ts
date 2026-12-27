/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ArgumentException } from "@noldova/context.exceptions";
import { type JsonObject, JsonReader } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class KeptText {
  private static readonly FIELDS: readonly string[] = [Resources.keyField, Resources.nameField, Resources.textField, Resources.hasFilesField];

  public readonly key: string;
  public readonly name: string;
  public readonly text: string;
  public readonly hasFiles: boolean;

  public constructor(key: string, name: string, text: string, hasFiles: boolean = false) {
    KeptText.require(key, Resources.keptTextKeyLimit, Resources.keyField);
    KeptText.require(name, Resources.keptTextNameLimit, Resources.nameField);
    if (text.length > Resources.keptTextLimit)
      throw new ArgumentException(Resources.keptTextTooLong, Resources.textField);

    this.key = key;
    this.name = name;
    this.text = text;
    this.hasFiles = hasFiles;
  }

  public static fromJson(value: unknown, path?: string): KeptText {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, KeptText.FIELDS);
    return WireContract.create(reader, () => new KeptText(
      reader.readString(Resources.keyField),
      reader.readString(Resources.nameField),
      reader.readString(Resources.textField),
      reader.readBoolean(Resources.hasFilesField)));
  }

  public toJson(): JsonObject {
    return { [Resources.keyField]: this.key, [Resources.nameField]: this.name, [Resources.textField]: this.text, [Resources.hasFilesField]: this.hasFiles };
  }

  private static require(value: string, limit: number, field: string): void {
    ArgumentException.throwIfNullOrWhitespace(value, field);
    if (value.length > limit)
      throw new ArgumentException(Resources.keptTextLabelTooLong, field);
  }
}
