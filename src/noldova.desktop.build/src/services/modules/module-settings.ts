/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import path from "node:path";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";
import { JsonReader, type JsonObject } from "@noldova/context.json";

import { BuildException } from "../../exceptions/build.exception.ts";
import type { IModuleSettingsFile } from "../../interfaces/i-module-settings-file.ts";
import type { ISettingsPageJson } from "../../interfaces/i-settings-page-json.ts";
import { TextFile } from "../files/text-file.ts";
import { Resources } from "../../resources.ts";

export class ModuleSettings {
  public static async readAsync(
    root: string,
    folder: string,
    dependencies: readonly string[],
    contributions: ReadonlyMap<string, readonly string[]>
  ): Promise<IModuleSettingsFile> {
    const file = Resources.formatFolderFile(folder, Resources.settingsFileName);
    const declared = contributions.get(Resources.settingsKind) ?? [];
    const declaredPages = contributions.get(Resources.settingsPagesKind) ?? [];
    if (!existsSync(path.join(root, file))) {
      if (declared.length > 0 || declaredPages.length > 0)
        throw new BuildException(Resources.formatSettingsMissing(folder, file));
      return { settings: [], pages: [], checks: new Map() };
    }
    let value: JsonObject;
    try {
      value = JsonReader.parse(await TextFile.readAsync(path.join(root, file))).toJson();
    }
    catch (error) {
      throw new BuildException(Resources.formatJsonFileUnreadable(file), new ExceptionOptions(error));
    }
    const top = new Map(Object.entries(value));
    const settings = top.get(Resources.settingsKind);
    if (!Array.isArray(settings) || [...top.keys()].some(t => !Resources.settingsFileFields.includes(t)))
      throw new BuildException(Resources.formatSettingsFileInvalid(file));
    const scopes = contributions.get(Resources.settingScopesKind) ?? [];
    const commands = contributions.get(Resources.commandsKind) ?? [];
    const checks = new Map<string, (candidate: unknown, conditions: readonly string[]) => boolean>();
    const failAt = (index: number, problem: string): BuildException =>
      new BuildException(Resources.formatModuleFileProblem(file, Resources.formatIndexedProblem(Resources.settingsKind, index, problem)));
    const definitions = settings.map((t, index) => ModuleSettings.readDefinition(t, (problem: string) => failAt(index, problem), dependencies, scopes, commands, checks));
    const unmatched = definitions.findIndex(t => Resources.shownWhileField in t && !ModuleSettings.isMatch(t[Resources.shownWhileField], definitions));
    if (unmatched >= 0)
      throw failAt(unmatched, Resources.settingShownWhileInvalid);
    const names = definitions.map(t => String(t[Resources.nameField]));
    const undefinedNames = declared.filter(t => !names.includes(t));
    if (new Set(names).size !== names.length || undefinedNames.length > 0 || names.some(t => !declared.includes(t)))
      throw new BuildException(Resources.formatSettingsMismatch(file));
    const pages = ModuleSettings.readPages(top.get(Resources.pagesField) ?? [], file, declaredPages);
    return { settings: definitions, pages, checks };
  }

  private static readPages(value: unknown, file: string, declared: readonly string[]): readonly ISettingsPageJson[] {
    const records = Array.isArray(value) ? value.map(t => ModuleSettings.record(t)) : [null];
    const pages = records.map((t, index) => {
      if (Object.isNull(t) || t.size !== Resources.settingsPageFields.length || !Resources.settingsPageFields.every(u => t.has(u)) || !Object.isString(t.get(Resources.nameField))
        || !ModuleSettings.isText(t.get(Resources.titleField)))
        throw new BuildException(Resources.formatSettingsPageInvalid(file, index));
      return { name: String(t.get(Resources.nameField)), title: String(t.get(Resources.titleField)) };
    });
    const names = pages.map(t => t.name);
    if (new Set(names).size !== names.length || declared.some(t => !names.includes(t)) || names.some(t => !declared.includes(t)))
      throw new BuildException(Resources.formatSettingsPagesMismatch(file));
    return pages;
  }

  private static readDefinition(
    value: unknown,
    fail: (problem: string) => BuildException,
    dependencies: readonly string[],
    ownScopes: readonly string[],
    commands: readonly string[],
    checks: Map<string, (candidate: unknown, conditions: readonly string[]) => boolean>
  ): Readonly<Record<string, unknown>> {
    const record = ModuleSettings.record(value);
    if (Object.isNull(record) || !Resources.settingFields.every(t => record.has(t))
      || record.size !== Resources.settingFields.length + Resources.settingOptionalFields.filter(t => record.has(t)).length)
      throw fail(Resources.settingFieldsInvalid);
    if (!Resources.settingTextFields.every(t => ModuleSettings.isText(record.get(t))))
      throw fail(Resources.settingTextsBlank);
    const accepts = ModuleSettings.readType(record.get(Resources.typeField), fail, commands);
    if (!accepts(record.get(Resources.defaultField), Resources.settingOptionConditions))
      throw fail(Resources.settingDefaultInvalid);
    if (!accepts(record.get(Resources.defaultField), []))
      throw fail(Resources.settingDefaultConditional);
    const locality = record.get(Resources.localityField);
    if (!Object.isString(locality) || !Resources.settingLocalities.includes(locality))
      throw fail(Resources.settingLocalityInvalid);
    if (!ModuleSettings.isCondition(record, Resources.settingConditions))
      throw fail(Resources.settingShownWithInvalid);
    if (record.has(Resources.platformsField) && !ModuleSettings.isPlatforms(record.get(Resources.platformsField)))
      throw fail(Resources.settingPlatformsInvalid);
    const scopes = record.get(Resources.scopesField);
    const isScope = (scope: unknown): boolean => Object.isString(scope) &&
      (ownScopes.includes(scope) || dependencies.some(t => scope.startsWith(Resources.formatQualifiedPrefix(t))));
    if (!Array.isArray(scopes) || !scopes.every(isScope) || new Set(scopes).size !== scopes.length || (locality === Resources.deviceLocality && scopes.length > 0))
      throw fail(Resources.settingScopesInvalid);
    checks.set(String(record.get(Resources.nameField)), accepts);
    return Object.fromEntries(record);
  }

  private static isMatch(value: unknown, definitions: readonly Readonly<Record<string, unknown>>[]): boolean {
    const match = ModuleSettings.record(value);
    const setting = definitions.find(t => t[Resources.nameField] === match?.get(Resources.settingField));
    if (match?.size !== Resources.settingMatchFields.length || Object.isUndefined(setting) || Resources.shownWhileField in setting)
      return false;
    const type = ModuleSettings.record(setting[Resources.typeField]);
    if (type?.get(Resources.kindField) === Resources.booleanType)
      return Object.isBoolean(match.get(Resources.valueField));
    const options = type?.get(Resources.optionsField);
    return Array.isArray(options) && match.has(Resources.valueField) && options.some(t => ModuleSettings.record(t)?.get(Resources.valueField) === match.get(Resources.valueField));
  }

  private static isPlatforms(value: unknown): boolean {
    return Array.isArray(value) && value.length > 0 && value.every(t => Object.isString(t) && Resources.modulePlatforms.includes(t)) && new Set(value).size === value.length;
  }

  private static readType(
    value: unknown,
    fail: (problem: string) => BuildException,
    commands: readonly string[]
  ): (candidate: unknown, conditions: readonly string[]) => boolean {
    const record = ModuleSettings.record(value);
    const kind = record?.get(Resources.kindField);
    const fields = kind === Resources.choiceType && record?.has(Resources.dynamicField) === true ? Resources.settingDynamicChoiceFields
      : kind === Resources.textType && record?.has(Resources.checkedField) === true ? Resources.settingCheckedTextFields
        : kind === Resources.numberType ? [Resources.minimumField, Resources.maximumField, Resources.stepField, ...Resources.settingNumberOptionalFields.filter(t => record?.has(t) === true)]
          : kind === Resources.listType ? [Resources.maxLengthField, ...Resources.settingListOptionalFields.filter(t => record?.has(t) === true)]
            : Object.isString(kind) ? Resources.settingKindFields.get(kind) : undefined;
    if (Object.isNull(record) || Object.isUndefined(fields) || record.size !== fields.length + 1 || !fields.every(t => record.has(t)))
      throw fail(Resources.settingTypeInvalid);
    switch (kind) {
      case Resources.choiceType:
        if (record.has(Resources.dynamicField)) {
          if (record.get(Resources.dynamicField) !== true)
            throw fail(Resources.settingDynamicChoiceInvalid);
          return t => Object.isString(t);
        }
        return ModuleSettings.readChoice(record.get(Resources.optionsField), fail);
      case Resources.numberType:
        if (record.has(Resources.displayField) && record.get(Resources.displayField) !== Resources.sliderDisplay)
          throw fail(Resources.settingNumberDisplayInvalid);
        if (record.has(Resources.settingUnlimitedField) && record.get(Resources.settingUnlimitedField) !== true)
          throw fail(Resources.settingNumberUnlimitedInvalid);
        return ModuleSettings.readNumber(record.get(Resources.minimumField), record.get(Resources.maximumField), record.get(Resources.stepField),
          record.has(Resources.settingUnlimitedField), fail);
      case Resources.textType: {
        const maxLength = record.get(Resources.maxLengthField);
        if (!Number.isInteger(maxLength) || Number(maxLength) <= 0)
          throw fail(Resources.settingTextMaxLengthInvalid);
        if (record.has(Resources.checkedField) && record.get(Resources.checkedField) !== true)
          throw fail(Resources.settingCheckedTextInvalid);
        return t => Object.isString(t) && t.length <= Number(maxLength);
      }
      case Resources.modulesType:
        return t => Array.isArray(t) && t.every(ModuleSettings.isText) && new Set(t).size === t.length;
      case Resources.listType:
        return ModuleSettings.readList(record.get(Resources.maxLengthField), record.has(Resources.checkedField) ? record.get(Resources.checkedField) : true,
          record.has(Resources.settingSplitField) ? record.get(Resources.settingSplitField) : [], fail);
      case Resources.actionType:
        if (!commands.includes(String(record.get(Resources.commandField))) || !ModuleSettings.isText(record.get(Resources.labelField)))
          throw fail(Resources.settingActionInvalid);
        return t => Object.isNull(t);
      default:
        return t => Object.isBoolean(t);
    }
  }

  private static readChoice(options: unknown, fail: (problem: string) => BuildException): (candidate: unknown, conditions: readonly string[]) => boolean {
    const records = Array.isArray(options) ? options.map(t => ModuleSettings.record(t)) : [];
    const conditions = new Map<unknown, unknown>();
    for (const record of records) {
      if (Object.isNull(record) || !ModuleSettings.isOption(record))
        throw fail(Resources.settingChoiceInvalid);
      if (record.get(Resources.shownWithField) === Resources.settingDefaultCondition)
        throw fail(Resources.settingOptionDefaultConditionInvalid);
      if (!ModuleSettings.isCondition(record, Resources.settingOptionConditions))
        throw fail(Resources.settingOptionShownWithInvalid);
      conditions.set(record.get(Resources.valueField), record.get(Resources.shownWithField) ?? null);
    }
    if (conditions.size === 0 || conditions.size !== records.length)
      throw fail(Resources.settingChoiceInvalid);
    return (t, met) => {
      const condition = conditions.get(t);
      return Object.isNull(condition) || (Object.isString(condition) && met.includes(condition));
    };
  }

  private static isOption(record: ReadonlyMap<string, unknown>): boolean {
    const value = record.get(Resources.valueField);
    return record.size === Resources.settingChoiceOptionFields.length + (record.has(Resources.shownWithField) ? 1 : 0)
      && (value === String.empty || ModuleSettings.isText(value)) && ModuleSettings.isText(record.get(Resources.titleField));
  }

  private static isCondition(record: ReadonlyMap<string, unknown>, conditions: readonly string[]): boolean {
    return !record.has(Resources.shownWithField) || conditions.some(t => t === record.get(Resources.shownWithField));
  }

  private static readNumber(
    minimum: unknown,
    maximum: unknown,
    step: unknown,
    isUnlimited: boolean,
    fail: (problem: string) => BuildException
  ): (candidate: unknown, conditions: readonly string[]) => boolean {
    if (![minimum, maximum, step].every(t => Object.isNumber(t) && Number.isFinite(t)) || Number(minimum) > Number(maximum) || Number(step) <= 0)
      throw fail(Resources.settingNumberInvalid);
    return t => {
      if (Object.isNull(t))
        return isUnlimited;
      const steps = (Number(t) - Number(minimum)) / Number(step);
      return Object.isNumber(t) && t >= Number(minimum) && t <= Number(maximum) && Math.abs(steps - Math.round(steps)) < Resources.settingStepTolerance;

    };
  }

  private static record(value: unknown): Map<string, unknown> | null {
    return Object.isPlainObject(value) ? new Map<string, unknown>(Object.entries(value)) : null;
  }

  private static readList(
    maxLength: unknown,
    checked: unknown,
    split: unknown,
    fail: (problem: string) => BuildException
  ): (candidate: unknown, conditions: readonly string[]) => boolean {
    const isSplit = Array.isArray(split) && split.every(t => Object.isString(t) && t.length > 0) && new Set(split).size === split.length;
    if (!Number.isInteger(maxLength) || Number(maxLength) <= 0 || checked !== true || !isSplit)
      throw fail(Resources.settingListInvalid);
    return t => Array.isArray(t) && t.every(u => ModuleSettings.isText(u) && String(u).length <= Number(maxLength));
  }

  private static isText(value: unknown): boolean {
    return Object.isString(value) && !String.isNullOrWhitespace(value);
  }
}
