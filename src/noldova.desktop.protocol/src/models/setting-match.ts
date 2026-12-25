/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { JsonReader, type JsonObject } from "@noldova/context.json";

import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";
import { QualifiedName } from "./qualified-name.js";

export class SettingMatch {
  private static readonly FIELDS: readonly string[] = [Resources.settingField, Resources.valueField];

  public readonly setting: QualifiedName;
  public readonly value: string;

  public constructor(setting: QualifiedName, value: string) {
    this.setting = setting;
    this.value = value;
  }

  public static fromJson(value: unknown, path?: string): SettingMatch {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, SettingMatch.FIELDS);
    return WireContract.create(reader, () => new SettingMatch(
      QualifiedName.parse(reader.readString(Resources.settingField), Resources.settingField), reader.readString(Resources.valueField)));
  }

  public toJson(): JsonObject {
    return { [Resources.settingField]: this.setting.text, [Resources.valueField]: this.value };
  }
}
