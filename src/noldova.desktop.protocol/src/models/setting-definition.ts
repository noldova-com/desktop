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

import { SettingCondition } from "../enums/setting-condition.js";
import { SettingLocality } from "../enums/setting-locality.js";
import { Resources } from "../resources.js";
import { WireContract } from "../services/wire-contract.js";
import { QualifiedName } from "./qualified-name.js";
import { SettingMatch } from "./setting-match.js";
import { SettingType } from "./setting-type.js";

export class SettingDefinition {
  private static readonly FIELDS: readonly string[] = [
    Resources.nameField, Resources.titleField, Resources.descriptionField, Resources.typeField, Resources.defaultField,
    Resources.localityField, Resources.scopesField, Resources.pageField, Resources.groupField, Resources.shownWithField,
    Resources.shownWhileField, Resources.platformsField
  ];

  public readonly name: QualifiedName;
  public readonly title: string;
  public readonly description: string;
  public readonly type: SettingType;
  public readonly defaultValue: JsonValue;
  public readonly locality: SettingLocality;
  public readonly scopes: readonly QualifiedName[];
  public readonly page: string;
  public readonly group: string;
  public readonly shownWith: SettingCondition | null;
  public readonly shownWhile: SettingMatch | null;
  public readonly platforms: readonly string[] | null;

  public constructor(
    name: QualifiedName,
    title: string,
    description: string,
    type: SettingType,
    defaultValue: JsonValue,
    locality: SettingLocality,
    scopes: readonly QualifiedName[],
    page: string,
    group: string,
    shownWith: SettingCondition | null = null,
    shownWhile: SettingMatch | null = null,
    platforms: readonly string[] | null = null
  ) {
    const blank = [[title, Resources.titleField], [description, Resources.descriptionField], [page, Resources.pageField], [group, Resources.groupField]].find(([text]) => String.isNullOrWhitespace(text));
    if (!Object.isUndefined(blank))
      throw new ArgumentException(Resources.settingTextInvalid, blank[1]);
    if (!type.accepts(defaultValue))
      throw new ArgumentException(Resources.settingDefaultInvalid, Resources.defaultField);
    if (new Set(scopes.map(t => t.text)).size !== scopes.length || (locality === SettingLocality.Device && scopes.length > 0))
      throw new ArgumentException(Resources.settingScopesInvalid, Resources.scopesField);
    if (shownWhile?.setting.text === name.text)
      throw new ArgumentException(Resources.settingShownWhileInvalid, Resources.shownWhileField);
    if (!Object.isNull(platforms) && (platforms.length === 0 || new Set(platforms).size < platforms.length || platforms.some(t => !Resources.settingPlatforms.includes(t))))
      throw new ArgumentException(Resources.settingPlatformsInvalid, Resources.platformsField);

    this.name = name;
    this.title = title;
    this.description = description;
    this.type = type;
    this.defaultValue = defaultValue;
    this.locality = locality;
    this.scopes = [...scopes];
    this.page = page;
    this.group = group;
    this.shownWith = shownWith;
    this.shownWhile = shownWhile;
    this.platforms = Object.isNull(platforms) ? null : [...platforms];
  }

  public static fromJson(value: unknown, path?: string): SettingDefinition {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, SettingDefinition.FIELDS);
    const type = SettingType.fromJson(reader.readObject(Resources.typeField).toJson(), Resources.formatFieldPath(reader.path, Resources.typeField));
    const shownWhile = reader.hasField(Resources.shownWhileField)
      ? SettingMatch.fromJson(reader.readObject(Resources.shownWhileField).toJson(), Resources.formatFieldPath(reader.path, Resources.shownWhileField)) : null;
    return WireContract.create(reader, () => new SettingDefinition(
      QualifiedName.parse(reader.readString(Resources.nameField), Resources.nameField),
      reader.readString(Resources.titleField),
      reader.readString(Resources.descriptionField),
      type,
      reader.readValue(Resources.defaultField),
      reader.readOneOf(Resources.localityField, Object.values(SettingLocality)),
      reader.readStringArray(Resources.scopesField).map(t => QualifiedName.parse(t, Resources.scopesField)),
      reader.readString(Resources.pageField),
      reader.readString(Resources.groupField),
      reader.hasField(Resources.shownWithField) ? reader.readOneOf(Resources.shownWithField, Object.values(SettingCondition)) : null,
      shownWhile,
      reader.hasField(Resources.platformsField) ? reader.readStringArray(Resources.platformsField) : null));
  }

  public isScopedBy(scope: QualifiedName): boolean {
    return this.scopes.some(t => t.text === scope.text);
  }

  public toJson(): JsonObject {
    return {
      [Resources.nameField]: this.name.text,
      [Resources.titleField]: this.title,
      [Resources.descriptionField]: this.description,
      [Resources.typeField]: this.type.toJson(),
      [Resources.defaultField]: this.defaultValue,
      [Resources.localityField]: this.locality,
      [Resources.scopesField]: this.scopes.map(t => t.text),
      [Resources.pageField]: this.page,
      [Resources.groupField]: this.group,
      ...Object.isNull(this.shownWith) ? {} : { [Resources.shownWithField]: this.shownWith },
      ...Object.isNull(this.shownWhile) ? {} : { [Resources.shownWhileField]: this.shownWhile.toJson() },
      ...Object.isNull(this.platforms) ? {} : { [Resources.platformsField]: [...this.platforms] }
    };
  }
}
