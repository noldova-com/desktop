/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createHash } from "node:crypto";

import { JsonReader, type JsonObject, type JsonValue } from "@noldova/context.json";
import { SettingKey, WireContract } from "@noldova/desktop.protocol";

import { Resources } from "../resources.js";

export class UnsavedSetting {
  private static readonly FIELDS: readonly string[] = [Resources.keyField, Resources.savedValueField];

  private readonly savedValue: string;

  public readonly key: SettingKey;

  private constructor(key: SettingKey, savedValue: string) {
    this.key = key;
    this.savedValue = savedValue;
  }

  public static create(key: SettingKey, value: JsonValue): UnsavedSetting {
    return new UnsavedSetting(key, UnsavedSetting.digest(value));
  }

  public static fromJson(value: unknown, path?: string): UnsavedSetting {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, UnsavedSetting.FIELDS);
    const key = reader.readObject(Resources.keyField);
    return new UnsavedSetting(SettingKey.fromJson(key.toJson(), key.path), reader.readString(Resources.savedValueField));
  }

  public hasValue(value: JsonValue): boolean {
    return this.savedValue === UnsavedSetting.digest(value);
  }

  public toJson(): JsonObject {
    return { [Resources.keyField]: this.key.toJson(), [Resources.savedValueField]: this.savedValue };
  }

  private static digest(value: JsonValue): string {
    return createHash(Resources.settingDigestAlgorithm).update(JSON.stringify(value)).digest(Resources.hexEncoding);
  }
}
