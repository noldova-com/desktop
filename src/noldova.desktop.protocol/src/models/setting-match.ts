/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";
import { QualifiedName } from "./qualified-name.js";

export class SettingMatch {
  private static readonly FIELDS: readonly string[] = [Resources.settingField, Resources.valueField];

  public readonly setting: QualifiedName;
  public readonly value: string | boolean;

  public constructor(setting: QualifiedName, value: string | boolean) {
    this.setting = setting;
    this.value = value;
  }

  public static fromJson(value: unknown, path?: string): SettingMatch {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, SettingMatch.FIELDS);
    return WireContract.create(reader, () => new SettingMatch(
      QualifiedName.parse(reader.readString(Resources.settingField), Resources.settingField),
      reader.hasField(Resources.valueField) && Object.isBoolean(reader.readValue(Resources.valueField)) ? reader.readBoolean(Resources.valueField) : reader.readString(Resources.valueField)));
  }

  public toJson(): JsonObject {
    return { [Resources.settingField]: this.setting.text, [Resources.valueField]: this.value };
  }
}
