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
import { QualifiedName } from "./qualified-name.js";
import { SettingDefinition } from "./setting-definition.js";
import { SettingEntry } from "./setting-entry.js";

export class SettingsSnapshot {
  private static readonly FIELDS: readonly string[] = [Resources.definitionsField, Resources.entriesField, Resources.hiddenField];

  public readonly definitions: readonly SettingDefinition[];
  public readonly entries: readonly SettingEntry[];
  public readonly hidden: readonly QualifiedName[];

  public constructor(definitions: readonly SettingDefinition[], entries: readonly SettingEntry[], hidden: readonly QualifiedName[] = []) {
    const defined = new Set(definitions.map(t => t.name.text));
    const named = entries.map(t => t.name.text);
    if (defined.size !== definitions.length || new Set(named).size !== named.length || named.some(t => !defined.has(t)))
      throw new ArgumentException(Resources.settingEntriesInvalid, Resources.entriesField);
    if (new Set(hidden.map(t => t.text)).size !== hidden.length || hidden.some(t => !defined.has(t.text)))
      throw new ArgumentException(Resources.settingsHiddenInvalid, Resources.hiddenField);

    this.definitions = [...definitions];
    this.entries = [...entries];
    this.hidden = [...hidden];
  }

  public static fromJson(value: unknown, path?: string): SettingsSnapshot {
    const reader = JsonReader.fromValue(value, path);
    WireContract.requireKnownFields(reader, SettingsSnapshot.FIELDS);
    const definitions = reader.readObjectArray(Resources.definitionsField).map(t => SettingDefinition.fromJson(t.toJson(), t.path));
    const entries = reader.readObjectArray(Resources.entriesField).map(t => SettingEntry.fromJson(t.toJson(), t.path));
    const hidden = reader.hasField(Resources.hiddenField) ? reader.readStringArray(Resources.hiddenField) : [];
    return WireContract.create(reader, () => new SettingsSnapshot(definitions, entries, hidden.map(t => QualifiedName.parse(t, Resources.hiddenField))));
  }

  public toJson(): JsonObject {
    return {
      [Resources.definitionsField]: this.definitions.map(t => t.toJson()),
      [Resources.entriesField]: this.entries.map(t => t.toJson()),
      ...this.hidden.length === 0 ? {} : { [Resources.hiddenField]: this.hidden.map(t => t.text) }
    };
  }
}
