/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { isDeepStrictEqual } from "node:util";
import type { Writable } from "node:stream";

import "@noldova/context.core";
import { JsonException, JsonReader, type JsonValue } from "@noldova/context.json";
import {
  KeyChord,
  QualifiedName,
  SettingChange,
  SettingEntry,
  SettingKey,
  SettingKind,
  SettingLocality,
  type SettingScope,
  SettingsSnapshot,
  type SettingValue,
  type SettingDefinition
} from "@noldova/desktop.protocol";

import { SettingNeedsDeviceException } from "../../exceptions/setting-needs-device.exception.js";
import { SettingScopeNotAllowedException } from "../../exceptions/setting-scope-not-allowed.exception.js";
import { SettingUnknownException } from "../../exceptions/setting-unknown.exception.js";
import { SettingValueInvalidException } from "../../exceptions/setting-value-invalid.exception.js";
import { CaughtFailure } from "../../models/caught-failure.js";
import { SavedSetting } from "../../models/saved-setting.js";
import { SettingColumns } from "../../models/setting-columns.js";
import { SettingRow } from "../../models/setting-row.js";
import { StoredSetting } from "../../models/stored-setting.js";
import { Resources } from "../../resources.js";
import type { ShellDatabase } from "../database/shell-database.js";
import { SettingEdit } from "./setting-edit.js";
import { SettingsTable } from "./settings-table.js";

export class SettingsService {
  private readonly table: SettingsTable;
  private readonly diagnostics: Writable;
  private readonly definitions: ReadonlyMap<string, SettingDefinition>;
  private readonly hidden: readonly QualifiedName[];
  private readonly fixed: ReadonlySet<string>;
  private readonly listeners: Set<(change: SettingChange) => void> = new Set();
  private readonly savedListeners: Set<(key: SettingKey) => void> = new Set();
  private readonly saving: Map<string, Promise<void>> = new Map();
  private readonly deviceListeners: Set<() => void> = new Set();
  private readonly reported: Set<string> = new Set();
  private ownDevice: string | null = null;

  public constructor(
    database: ShellDatabase,
    definitions: readonly SettingDefinition[],
    diagnostics: Writable,
    hidden: readonly QualifiedName[] = [],
    fixed: readonly QualifiedName[] = []
  ) {
    this.table = new SettingsTable(database, diagnostics);
    this.diagnostics = diagnostics;
    this.definitions = new Map(definitions.map(t => [t.name.text, t]));
    this.hidden = [...hidden];
    this.fixed = new Set(fixed.map(t => t.text));
  }

  public get device(): string | null {
    return this.ownDevice;
  }

  public useDevice(device: string): void {
    this.ownDevice = device;
    for (const definition of [...this.definitions.values()].filter(t => t.locality === SettingLocality.Device)) {
      const key = new SettingKey(definition.name, null, device);
      const stored = this.resolve(definition, key);
      if (!Object.isUndefined(stored))
        this.notify(new SettingChange(key, stored.value, true));
    }
    for (const listener of [...this.deviceListeners])
      listener();
  }

  public define(name: QualifiedName): SettingDefinition {
    const definition = this.definitions.get(name.text);
    if (Object.isUndefined(definition))
      throw new SettingUnknownException(name.text);
    return definition;
  }

  public read(key: SettingKey): JsonValue {
    const definition = this.define(key.name);
    SettingsService.requireListedScope(definition, key);
    return SettingsService.valueOf(definition, this.resolve(definition, key));
  }

  public readSaved(name: QualifiedName, device: string | null = null): SavedSetting {
    const definition = this.define(name);
    if (this.fixed.has(name.text) || (definition.locality === SettingLocality.Device && Object.isNull(device)))
      return new SavedSetting(definition.defaultValue, null, false);
    const columns = SettingsService.columns(this.normalize(definition, new SettingKey(name, null, device)));
    const saved = this.table.readSaved(SettingsService.rowColumns(definition, columns));
    return new SavedSetting(this.savedValueOf(definition, saved.texts, columns), saved.mark, this.table.isSaving(columns));
  }

  public readEntry(key: SettingKey): SettingEntry {
    const definition = this.define(key.name);
    const stored = this.resolve(definition, this.normalize(definition, key));
    return new SettingEntry(definition.name, SettingsService.valueOf(definition, stored), stored?.isOwn === true);
  }

  public readDevices(name: QualifiedName): ReadonlyMap<string, JsonValue> {
    const definition = this.define(name);
    if (this.fixed.has(name.text))
      return new Map();
    return new Map(this.table.readDevices(name.text).flatMap(t => {
      const device = t.columns.device;
      const value = Object.isNull(t.text) ? undefined : this.accept(definition, t.text, Resources.applicationScope, device);
      return Object.isUndefined(value) ? [] : [[device, value] as const];
    }));
  }

  public snapshot(device: string | null): SettingsSnapshot {
    const definitions = [...this.definitions.values()];
    return new SettingsSnapshot(definitions, definitions.map(t => {
      const stored = this.resolve(t, new SettingKey(t.name, null, device));
      return new SettingEntry(t.name, SettingsService.valueOf(t, stored), !Object.isUndefined(stored));
    }), this.hidden);
  }

  public write(write: SettingValue): Promise<string | null> {
    const definition = this.define(write.key.name);
    const key = this.normalize(definition, write.key);
    if (!definition.type.accepts(write.value))
      throw new SettingValueInvalidException(key.name.text);
    if (this.fixed.has(key.name.text))
      return Promise.resolve(null);

    const value = Object.isUndefined(write.base) ? write.value : SettingEdit.apply(definition, write.base, write.value, this.read(key));
    if (isDeepStrictEqual(value, definition.defaultValue) && isDeepStrictEqual(SettingsService.valueOf(definition, this.resolve(definition, key, true)), value))
      return this.clearAsync(definition, key, true);
    const saving = this.saveAsync(definition, key, JSON.stringify(value));
    this.notify(new SettingChange(key, value, true));
    return saving;
  }

  public reset(key: SettingKey): Promise<string | null> {
    const definition = this.define(key.name);
    const normalized = this.normalize(definition, key);
    if (this.fixed.has(key.name.text))
      return Promise.resolve(null);
    return this.clearAsync(definition, normalized, false);
  }

  private clearAsync(definition: SettingDefinition, normalized: SettingKey, isEdit: boolean): Promise<string | null> {
    const saving = this.saveAsync(definition, normalized, null, isEdit);
    this.notify(new SettingChange(normalized, this.read(normalized), false));
    return saving;
  }

  public setScopeParent(scope: SettingScope, parent: SettingScope | null): Promise<string | null> {
    return this.reportAsync(t => Resources.formatScopeNotSaved(Resources.formatScopeName(scope.name.text, scope.id), t), this.table.saveParentAsync(scope, parent));
  }

  public removeScope(scope: SettingScope): Promise<string | null> {
    return this.reportAsync(t => Resources.formatScopeNotSaved(Resources.formatScopeName(scope.name.text, scope.id), t), this.table.removeScopeAsync(scope));
  }

  public async readSavedAsync(key: SettingKey): Promise<JsonValue> {
    for (let saving = this.saving.get(key.name.text); !Object.isUndefined(saving); saving = this.saving.get(key.name.text))
      await saving;
    return this.read(key);
  }

  public onChanged(listener: (change: SettingChange) => void): Disposable {
    this.listeners.add(listener);
    return { [Symbol.dispose]: () => this.listeners.delete(listener) };
  }

  public onSaved(listener: (key: SettingKey) => void): Disposable {
    this.savedListeners.add(listener);
    return { [Symbol.dispose]: () => this.savedListeners.delete(listener) };
  }

  public onDeviceKnown(listener: () => void): Disposable {
    this.deviceListeners.add(listener);
    return { [Symbol.dispose]: () => this.deviceListeners.delete(listener) };
  }

  private static columns(key: SettingKey): SettingColumns {
    return new SettingColumns(key.name.text, key.scope?.name.text ?? Resources.applicationScope, key.scope?.id ?? Resources.applicationScope, key.device ?? Resources.sharedDevice);
  }

  private static valueOf(definition: SettingDefinition, stored: StoredSetting | undefined): JsonValue {
    return Object.isUndefined(stored) ? definition.defaultValue : stored.value;
  }

  private static requireListedScope(definition: SettingDefinition, key: SettingKey): void {
    if (!Object.isNull(key.scope) && !definition.isScopedBy(key.scope.name))
      throw new SettingScopeNotAllowedException(key.name.text, key.scope.name.text);
  }

  private saveAsync(definition: SettingDefinition, key: SettingKey, text: string | null, isEdit = false): Promise<string | null> {
    const columns = SettingsService.columns(key);
    const rows = definition.type.kind === SettingKind.KeyBindings ? this.bindingRows(columns, text, isEdit) : [new SettingRow(columns, text)];
    const value = this.savedValueOf(definition, rows.map(t => t.text), columns);
    const isSame = (texts: readonly (string | null)[]): boolean => isDeepStrictEqual(this.savedValueOf(definition, texts, columns), value);
    const saving = this.followSaveAsync(key, this.reportAsync(t => Resources.formatSettingNotSaved(key.name.text, t), this.table.saveAsync(rows, isSame, () => this.revert(definition, key))));
    this.follow(key.name.text, saving);
    return saving;
  }

  private savedValueOf(definition: SettingDefinition, texts: readonly (string | null)[], columns: SettingColumns): JsonValue {
    const value = this.acceptTexts(definition, texts, columns, Resources.applicationScope);
    return Object.isUndefined(value) ? definition.defaultValue : value;
  }

  private async followSaveAsync(key: SettingKey, saving: Promise<string | null>): Promise<string | null> {
    const failure = await saving;
    for (const listener of [...this.savedListeners])
      try {
        listener(key);
      }
      catch (error) {
        this.diagnostics.write(`${Resources.formatSettingListenerFailed(key.name.text, String(error))}\n`);
      }
    return failure;
  }

  private follow(name: string, saving: Promise<string | null>): void {
    const saved = Promise.allSettled([this.saving.get(name), saving]).then(() => {
      if (this.saving.get(name) === saved)
        this.saving.delete(name);
    });
    this.saving.set(name, saved);
  }

  private static pairedColumns(columns: SettingColumns): SettingColumns {
    return new SettingColumns(columns.name + Resources.pairedKeysSuffix, columns.scopeName, columns.scopeId, columns.device);
  }

  private static isPair(name: string, text: JsonValue): boolean {
    const command = QualifiedName.find(name);
    const key = Object.isString(text) ? KeyChord.findBinding(text) : null;
    return !Object.isNull(command) && !Object.isNull(key) && !Object.isNull(key.second) && key.canBind(command);
  }

  private static rowColumns(definition: SettingDefinition, columns: SettingColumns): readonly SettingColumns[] {
    return definition.type.kind === SettingKind.KeyBindings ? [columns, SettingsService.pairedColumns(columns)] : [columns];
  }

  private static pairEntries(text: string | null): ReadonlyMap<string, JsonValue> {
    const value = Object.isNull(text) ? undefined : SettingsService.parse(text);
    return new Map(Object.isPlainObject(value) ? Object.entries(value) : []);
  }

  private bindingRows(columns: SettingColumns, text: string | null, isEdit: boolean): readonly SettingRow[] {
    const pairs = SettingsService.pairedColumns(columns);
    if (Object.isNull(text) && !isEdit)
      return [new SettingRow(columns, null), new SettingRow(pairs, null)];
    const entries = Object.isNull(text) ? [] : Object.entries(JsonReader.parse(text).toJson());
    const stored = this.table.read(columns);
    const previous = Object.isNull(stored) ? undefined : SettingsService.parse(stored);
    const existing = new Map<string, JsonValue>(Object.isPlainObject(previous) ? Object.entries(previous) : []);
    const next = new Map<string, JsonValue>(entries);
    const paired = new Map([...SettingsService.pairEntries(this.table.read(pairs))].filter(([command, key]) =>
      !SettingsService.isPair(command, key) && next.get(command) === existing.get(command)));
    const singles = new Map<string, JsonValue>();
    for (const [command, key] of entries) {
      if (SettingsService.isPair(command, key)) {
        paired.set(command, key);
        const old = existing.get(command);
        if (Object.isNull(old) || (Object.isString(old) && !Object.isNull(KeyChord.find(old))))
          singles.set(command, old);
      }
      else
        singles.set(command, key);
    }
    return [new SettingRow(columns, Object.isNull(text) ? null : JSON.stringify(Object.fromEntries(singles))),
      new SettingRow(pairs, paired.size === 0 ? null : JSON.stringify(Object.fromEntries(paired)))];
  }

  private async reportAsync(format: (reason: string) => string, saving: Promise<string | null>): Promise<string | null> {
    const failure = await saving;
    if (!Object.isNull(failure))
      this.diagnostics.write(`${format(failure)}\n`);
    return failure;
  }

  private revert(definition: SettingDefinition, key: SettingKey): void {
    try {
      const stored = this.resolve(definition, key);
      this.notify(new SettingChange(key, SettingsService.valueOf(definition, stored), stored?.isOwn === true));
    }
    catch (error) {
      this.diagnostics.write(`${Resources.formatSettingListenerFailed(key.name.text, String(error))}\n`);
    }
  }

  private normalize(definition: SettingDefinition, key: SettingKey): SettingKey {
    SettingsService.requireListedScope(definition, key);
    if (definition.locality === SettingLocality.Shared)
      return new SettingKey(key.name, key.scope);
    if (Object.isNull(key.device))
      throw new SettingNeedsDeviceException(key.name.text);
    return key;
  }

  private resolve(definition: SettingDefinition, key: SettingKey, inherited: boolean = false): StoredSetting | undefined {
    const device = definition.locality === SettingLocality.Device ? key.device : null;
    if (this.fixed.has(definition.name.text) || (definition.locality === SettingLocality.Device && Object.isNull(device)))
      return undefined;
    for (const [index, scope] of this.chain(definition.locality === SettingLocality.Device ? null : key.scope).slice(inherited ? 1 : 0).entries()) {
      if (!Object.isNull(scope) && !definition.isScopedBy(scope.name))
        continue;
      const columns = SettingsService.columns(new SettingKey(definition.name, scope, device));
      const value = this.acceptTexts(definition, SettingsService.rowColumns(definition, columns).map(t => this.table.read(t)), columns,
        Object.isNull(scope) ? Resources.applicationScope : Resources.formatScopeName(scope.name.text, scope.id));
      if (!Object.isUndefined(value))
        return new StoredSetting(value, !inherited && index === 0);
    }
    return undefined;
  }

  private acceptTexts(definition: SettingDefinition, [text, pairs]: readonly (string | null)[], columns: SettingColumns, scopeName: string): JsonValue | undefined {
    const value = Object.isNullOrUndefined(text) ? undefined : this.accept(definition, text, scopeName, columns.device);
    if (Object.isNullOrUndefined(pairs))
      return value;
    const entries = [...SettingsService.pairEntries(pairs)];
    const valid = entries.filter(([name, binding]) => SettingsService.isPair(name, binding));
    const pairsName = SettingsService.pairedColumns(columns).name;
    if (valid.length !== entries.length && !this.reported.has(pairsName)) {
      this.reported.add(pairsName);
      this.diagnostics.write(Resources.formatSettingValueIgnored(pairsName, columns.scopeName, columns.device));
    }
    return valid.length === 0 ? value : { ...Object.isPlainObject(value) ? value : {}, ...Object.fromEntries(valid) };
  }

  private chain(scope: SettingScope | null): readonly (SettingScope | null)[] {
    const chain: SettingScope[] = [];
    let current = scope;
    while (!Object.isNull(current) && !chain.some(t => t.equals(current))) {
      chain.push(current);
      current = this.table.parentOf(current);
    }
    return [...chain, null];
  }

  private accept(definition: SettingDefinition, text: string, scope: string, device: string): JsonValue | undefined {
    const parsed = SettingsService.parse(text);
    const value = Object.isUndefined(parsed) ? undefined : definition.type.fromStored(parsed);
    if (definition.type.kind === SettingKind.KeyBindings && Object.isPlainObject(value))
      return value;
    if (!Object.isUndefined(value) && definition.type.accepts(value))
      return value;
    const report = Resources.formatSettingReport(definition.name.text, scope, device);
    if (!this.reported.has(report)) {
      this.reported.add(report);
      this.diagnostics.write(Resources.formatSettingValueIgnored(definition.name.text, scope, device));
    }
    return undefined;
  }

  private notify(change: SettingChange): void {
    for (const listener of [...this.listeners])
      listener(change);
  }

  private static parse(text: string): JsonValue | undefined {
    try {
      return JsonReader.parseValue(text);
    }
    catch (error) {
      CaughtFailure.expect(error, JsonException);
      return undefined;
    }
  }
}
