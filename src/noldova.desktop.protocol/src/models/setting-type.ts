/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject, type JsonValue } from "@noldova/context.json";

import { SettingKind } from "../enums/setting-kind.js";
import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";
import { KeyChord } from "./key-chord.js";
import { QualifiedName } from "./qualified-name.js";
import { SettingOption } from "./setting-option.js";

export class SettingType {
  private static readonly KIND_FIELDS: Readonly<Record<SettingKind, readonly string[]>> = {
    [SettingKind.Boolean]: [],
    [SettingKind.Choice]: [Resources.optionsField, Resources.dynamicField],
    [SettingKind.Number]: [Resources.minimumField, Resources.maximumField, Resources.stepField, Resources.displayField, Resources.unlimitedField],
    [SettingKind.Text]: [Resources.maxLengthField, Resources.checkedField],
    [SettingKind.Modules]: [],
    [SettingKind.KeyBindings]: [],
    [SettingKind.Languages]: [],
    [SettingKind.Action]: [Resources.commandField, Resources.labelField],
    [SettingKind.List]: [Resources.maxLengthField, Resources.checkedField, Resources.splitField]
  };

  public readonly kind: SettingKind;
  public readonly options: readonly SettingOption[];
  public readonly isDynamic: boolean;
  public readonly isChecked: boolean;
  public readonly isSlider: boolean;
  public readonly isUnlimited: boolean;
  public readonly minimum: number | null;
  public readonly maximum: number | null;
  public readonly step: number | null;
  public readonly maxLength: number | null;
  public readonly command: QualifiedName | null;
  public readonly label: string | null;
  public readonly separators: readonly string[];

  private constructor(
    kind: SettingKind,
    options: readonly SettingOption[],
    minimum: number | null,
    maximum: number | null,
    step: number | null,
    maxLength: number | null,
    command: QualifiedName | null = null,
    label: string | null = null,
    isDynamic: boolean = false,
    isChecked: boolean = false,
    separators: readonly string[] = [],
    isSlider: boolean = false,
    isUnlimited: boolean = false) {
    this.kind = kind;
    this.options = options;
    this.isDynamic = isDynamic;
    this.isChecked = isChecked;
    this.isSlider = isSlider;
    this.isUnlimited = isUnlimited;
    this.minimum = minimum;
    this.maximum = maximum;
    this.step = step;
    this.maxLength = maxLength;
    this.command = command;
    this.label = label;
    this.separators = separators;
  }

  public static boolean(): SettingType {
    return new SettingType(SettingKind.Boolean, [], null, null, null, null);
  }

  public static choice(options: readonly SettingOption[]): SettingType {
    if (options.length === 0 || new Set(options.map(t => t.value)).size !== options.length)
      throw new ArgumentException(Resources.settingOptionsInvalid, Resources.optionsField);
    return new SettingType(SettingKind.Choice, [...options], null, null, null, null);
  }

  public static dynamicChoice(): SettingType {
    return new SettingType(SettingKind.Choice, [], null, null, null, null, null, null, true);
  }

  public static number(minimum: number, maximum: number, step: number, isSlider: boolean = false, isUnlimited: boolean = false): SettingType {
    if (![minimum, maximum, step].every(t => Number.isFinite(t)) || minimum > maximum || step <= 0)
      throw new ArgumentException(Resources.settingRangeInvalid, Resources.minimumField);
    return new SettingType(SettingKind.Number, [], minimum, maximum, step, null, null, null, false, false, [], isSlider, isUnlimited);
  }

  public static text(maxLength: number, isChecked: boolean = false): SettingType {
    if (!Number.isInteger(maxLength) || maxLength <= 0)
      throw new ArgumentException(Resources.settingMaxLengthInvalid, Resources.maxLengthField);
    return new SettingType(SettingKind.Text, [], null, null, null, maxLength, null, null, false, isChecked);
  }

  public static list(maxLength: number, isChecked: boolean = false, separators: readonly string[] = []): SettingType {
    if (!Number.isInteger(maxLength) || maxLength <= 0)
      throw new ArgumentException(Resources.settingMaxLengthInvalid, Resources.maxLengthField);
    if (separators.some(t => t.length === 0) || new Set(separators).size !== separators.length)
      throw new ArgumentException(Resources.settingSplitInvalid, Resources.splitField);
    return new SettingType(SettingKind.List, [], null, null, null, maxLength, null, null, false, isChecked, [...separators]);
  }

  public static modules(): SettingType {
    return new SettingType(SettingKind.Modules, [], null, null, null, null);
  }

  public static keyBindings(): SettingType {
    return new SettingType(SettingKind.KeyBindings, [], null, null, null, null);
  }

  public static languages(): SettingType {
    return new SettingType(SettingKind.Languages, [], null, null, null, null);
  }

  public static action(command: QualifiedName, label: string): SettingType {
    if (String.isNullOrWhitespace(label))
      throw new ArgumentException(Resources.settingLabelInvalid, Resources.labelField);
    return new SettingType(SettingKind.Action, [], null, null, null, null, command, label);
  }

  public static fromJson(value: unknown, path?: string): SettingType {
    const reader = JsonReader.fromValue(value, path);
    const kind = reader.readOneOf(Resources.kindField, Object.values(SettingKind));
    WireContract.requireKnownFields(reader, [Resources.kindField, ...SettingType.KIND_FIELDS[kind]]);
    return WireContract.create(reader, () => {
      switch (kind) {
        case SettingKind.Choice:
          if (reader.hasField(Resources.dynamicField)) {
            if (!reader.readBoolean(Resources.dynamicField) || reader.hasField(Resources.optionsField))
              throw new ArgumentException(Resources.settingChoiceSourceInvalid, Resources.dynamicField);
            return SettingType.dynamicChoice();
          }
          return SettingType.choice(reader.readObjectArray(Resources.optionsField).map(t => SettingOption.fromJson(t.toJson(), t.path)));
        case SettingKind.Number:
          if (reader.hasField(Resources.displayField) && reader.readString(Resources.displayField) !== Resources.sliderDisplay)
            throw new ArgumentException(Resources.settingDisplayInvalid, Resources.displayField);
          if (reader.hasField(Resources.unlimitedField) && !reader.readBoolean(Resources.unlimitedField))
            throw new ArgumentException(Resources.settingUnlimitedInvalid, Resources.unlimitedField);
          return SettingType.number(reader.readNumber(Resources.minimumField), reader.readNumber(Resources.maximumField), reader.readNumber(Resources.stepField),
            reader.hasField(Resources.displayField), reader.hasField(Resources.unlimitedField));
        case SettingKind.Text:
          if (reader.hasField(Resources.checkedField) && !reader.readBoolean(Resources.checkedField))
            throw new ArgumentException(Resources.settingCheckedInvalid, Resources.checkedField);
          return SettingType.text(reader.readInteger(Resources.maxLengthField), reader.hasField(Resources.checkedField));
        case SettingKind.List:
          if (reader.hasField(Resources.checkedField) && !reader.readBoolean(Resources.checkedField))
            throw new ArgumentException(Resources.settingCheckedInvalid, Resources.checkedField);
          return SettingType.list(reader.readInteger(Resources.maxLengthField), reader.hasField(Resources.checkedField),
            reader.hasField(Resources.splitField) ? reader.readStringArray(Resources.splitField) : []);
        case SettingKind.Modules:
          return SettingType.modules();
        case SettingKind.KeyBindings:
          return SettingType.keyBindings();
        case SettingKind.Languages:
          return SettingType.languages();
        case SettingKind.Action:
          return SettingType.action(QualifiedName.parse(reader.readString(Resources.commandField), Resources.commandField), reader.readString(Resources.labelField));
        default:
          return SettingType.boolean();
      }
    });
  }

  public accepts(value: JsonValue): boolean {
    switch (this.kind) {
      case SettingKind.Boolean:
        return Object.isBoolean(value);
      case SettingKind.Choice:
        return Object.isString(value) && (this.isDynamic || this.options.some(t => t.value === value));
      case SettingKind.Number:
        return Object.isNull(value) ? this.isUnlimited : Object.isNumber(value) && this.isInRange(value);
      case SettingKind.Text:
        return Object.isString(value) && value.length <= Number(this.maxLength);
      case SettingKind.Modules:
        return Array.isArray(value) && value.every(t => Object.isString(t) && !String.isNullOrWhitespace(t)) && new Set(value).size === value.length;
      case SettingKind.Languages:
        return Array.isArray(value) && value.every(t => Object.isString(t) && Resources.languageTagPattern.test(t)) && new Set(value).size === value.length;
      case SettingKind.Action:
        return Object.isNull(value);
      case SettingKind.List:
        return Array.isArray(value) && value.every(t => Object.isString(t) && !String.isNullOrWhitespace(t) && t.length <= Number(this.maxLength));
      default:
        return Object.isPlainObject(value) && Object.entries(value).every(([name, key]) => SettingType.isBinding(name, key));
    }
  }

  public hides(value: JsonValue): boolean {
    return this.options.some(t => t.isHidden && t.value === value);
  }

  public toJson(): JsonObject {
    return {
      [Resources.kindField]: this.kind,
      ...this.kind === SettingKind.Choice ? this.isDynamic ? { [Resources.dynamicField]: true } : { [Resources.optionsField]: this.options.map(t => t.toJson()) } : {},
      ...this.kind === SettingKind.Number ? {
        [Resources.minimumField]: this.minimum,
        [Resources.maximumField]: this.maximum,
        [Resources.stepField]: this.step,
        ...this.isSlider ? { [Resources.displayField]: Resources.sliderDisplay } : {},
        ...this.isUnlimited ? { [Resources.unlimitedField]: true } : {}
      } : {},
      ...this.kind === SettingKind.Text ? { [Resources.maxLengthField]: this.maxLength, ...this.isChecked ? { [Resources.checkedField]: true } : {} } : {},
      ...this.kind === SettingKind.Action ? { [Resources.commandField]: String(this.command), [Resources.labelField]: this.label } : {},
      ...this.kind === SettingKind.List ? {
        [Resources.maxLengthField]: this.maxLength,
        ...this.isChecked ? { [Resources.checkedField]: true } : {},
        ...this.separators.length > 0 ? { [Resources.splitField]: [...this.separators] } : {}
      } : {}
    };
  }

  public fromStored(value: JsonValue): JsonValue {
    if (this.kind !== SettingKind.List || !Object.isString(value) || this.separators.length === 0)
      return value;
    return this.separators.reduce<readonly string[]>((parts, separator) => parts.flatMap(t => t.split(separator)), [value]).map(t => t.trim()).filter(t => t.length > 0);
  }

  private static isBinding(name: string, key: JsonValue): boolean {
    const command = QualifiedName.find(name);
    return !Object.isNull(command) && (Object.isNull(key) || (Object.isString(key) && KeyChord.findBinding(key)?.canBind(command) === true));
  }

  private isInRange(value: number): boolean {
    const minimum = Number(this.minimum);
    const steps = (value - minimum) / Number(this.step);
    return value >= minimum && value <= Number(this.maximum) && Math.abs(steps - Math.round(steps)) < Resources.stepTolerance;
  }
}
