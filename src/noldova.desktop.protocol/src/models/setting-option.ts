/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { SettingCondition } from "../enums/setting-condition.js";
import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";

export class SettingOption {
  private static readonly FIELDS: readonly string[] = [Resources.valueField, Resources.titleField, Resources.shownWithField, Resources.hiddenField];

  public readonly value: string;
  public readonly title: string;
  public readonly shownWith: SettingCondition | null;
  public readonly isHidden: boolean;

  public constructor(value: string, title: string, shownWith: SettingCondition | null = null, isHidden: boolean = false) {
    const isValueBlank = value.length > 0 && String.isNullOrWhitespace(value);
    if (isValueBlank || String.isNullOrWhitespace(title))
      throw new ArgumentException(Resources.settingOptionsInvalid, isValueBlank ? Resources.valueField : Resources.titleField);

    this.value = value;
    this.title = title;
    this.shownWith = shownWith;
    this.isHidden = isHidden;
  }

  public static fromJson(value: unknown, path?: string): SettingOption {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, SettingOption.FIELDS);
    return WireContract.create(reader, () => new SettingOption(
      reader.readString(Resources.valueField),
      reader.readString(Resources.titleField),
      reader.hasField(Resources.shownWithField) ? reader.readOneOf(Resources.shownWithField, Object.values(SettingCondition)) : null,
      reader.hasField(Resources.hiddenField) && reader.readBoolean(Resources.hiddenField)));
  }

  public toJson(): JsonObject {
    return {
      [Resources.valueField]: this.value,
      [Resources.titleField]: this.title,
      ...Object.isNull(this.shownWith) ? {} : { [Resources.shownWithField]: this.shownWith },
      ...this.isHidden ? { [Resources.hiddenField]: true } : {}
    };
  }
}
