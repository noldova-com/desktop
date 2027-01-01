/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader, type JsonObject, type JsonValue } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { SettingKey } from "./setting-key.js";

export class SettingValue {
  public readonly key: SettingKey;
  public readonly value: JsonValue;
  public readonly base: JsonValue | undefined;

  public constructor(key: SettingKey, value: JsonValue, base?: JsonValue) {
    this.key = key;
    this.value = value;
    this.base = base;
  }

  public static fromJson(value: unknown, path?: string): SettingValue {
    const reader = JsonReader.fromValue(value, path);
    const written = reader.readValue(Resources.valueField);
    const base = reader.hasField(Resources.baseField) ? reader.readValue(Resources.baseField) : undefined;
    const key = Object.fromEntries(Object.entries(reader.toJson()).filter(([name]) => name !== Resources.valueField && name !== Resources.baseField));
    return new SettingValue(SettingKey.fromJson(key, reader.path), written, base);
  }

  public toJson(): JsonObject {
    return { ...this.key.toJson(), [Resources.valueField]: this.value, ...Object.isUndefined(this.base) ? {} : { [Resources.baseField]: this.base } };
  }
}
