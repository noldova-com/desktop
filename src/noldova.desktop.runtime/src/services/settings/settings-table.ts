/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import type { Writable } from "node:stream";

import "@noldova/context.core";
import { QualifiedName, SettingScope } from "@noldova/desktop.protocol";

import { ShellSaveKind } from "../../enums/shell-save-kind.js";
import type { IShellSaves } from "../../interfaces/i-shell-saves.js";
import { SavedPair } from "../../models/saved-pair.js";
import { SavedRows } from "../../models/saved-rows.js";
import { ScopeParent } from "../../models/scope-parent.js";
import { SettingColumns } from "../../models/setting-columns.js";
import { SettingRow } from "../../models/setting-row.js";
import { ShellChange } from "../../models/shell-change.js";
import { Resources } from "../../resources.js";
import type { ShellDatabase } from "../database/shell-database.js";
import { ShellTable } from "../database/shell-table.js";

export class SettingsTable {
  private readonly database: ShellDatabase;
  private readonly saves: IShellSaves;
  private readonly values: ShellTable<SavedRows<SettingRow>>;
  private readonly parents: ShellTable<SavedRows<ScopeParent | null>>;

  public constructor(database: ShellDatabase, diagnostics: Writable) {
    this.database = database;
    this.saves = database.shellSaves;
    this.values = new ShellTable(Resources.settingValuesTable, () => new SavedRows(database.readAll(Resources.readAllSettingValuesStatement).map(t => {
      const columns = new SettingColumns(String(t[Resources.nameColumn]), String(t[Resources.scopeNameColumn]), String(t[Resources.scopeIdColumn]), String(t[Resources.deviceColumn]));
      return [SettingsTable.keyOf(columns), new SettingRow(columns, String(t[Resources.valueColumn]))] as const;
    })), diagnostics);
    this.parents = new ShellTable(Resources.settingScopesTable, () => new SavedRows(database.readAll(Resources.readAllScopeParentsStatement).map(t => [
      SettingsTable.nameOf(String(t[Resources.scopeNameColumn]), String(t[Resources.scopeIdColumn])),
      new ScopeParent(String(t[Resources.parentNameColumn]), String(t[Resources.parentIdColumn]))
    ] as const)), diagnostics);
  }

  public read(columns: SettingColumns): string | null {
    return this.values.value.find(SettingsTable.keyOf(columns))?.text ?? null;
  }

  public readSaved(name: string, device: string): SavedPair {
    const rows = new Map(this.database.readAll(Resources.readSavedSettingStatement, name, device).map(t => [String(t[Resources.scopeNameColumn]), String(t[Resources.valueColumn])]));
    return new SavedPair(rows.get(Resources.applicationScope) ?? null, rows.get(Resources.settingMarkScope) ?? null);
  }

  public isSaving(columns: SettingColumns): boolean {
    return this.values.value.isPending(SettingsTable.keyOf(columns));
  }

  public readDevices(name: string): readonly SettingRow[] {
    return this.values.value.list().filter(t =>
      t.columns.name === name && t.columns.scopeName === Resources.applicationScope && t.columns.scopeId === Resources.applicationScope && t.columns.device !== Resources.sharedDevice);
  }

  public parentOf(scope: SettingScope): SettingScope | null {
    const parent = this.parents.value.find(SettingsTable.nameOf(scope.name.text, scope.id)) ?? null;
    return Object.isNull(parent) ? null : new SettingScope(QualifiedName.parse(parent.name), parent.id);
  }

  public saveAsync(columns: SettingColumns, text: string | null, isSame: (text: string | null) => boolean, onReverted: () => void): Promise<string | null> {
    return this.saveValueAsync(this.values.value, columns, text, isSame, onReverted);
  }

  public saveParentAsync(scope: SettingScope, parent: SettingScope | null): Promise<string | null> {
    return this.saveScopeParentAsync(this.parents.value, scope, parent);
  }

  public removeScopeAsync(scope: SettingScope): Promise<string | null> {
    return this.removeValuesAndParentAsync(this.values.value, this.parents.value, scope);
  }

  private async saveValueAsync(values: SavedRows<SettingRow>, columns: SettingColumns, text: string | null, isSame: (text: string | null) => boolean, onReverted: () => void): Promise<string | null> {
    const key = SettingsTable.keyOf(columns);
    const mark = columns.scopeName === Resources.applicationScope
      ? [SettingsTable.markOf(columns, [text, ...values.candidates(key).map(t => t?.text ?? null).filter(isSame)])]
      : [];
    const pending = values.set(key, new SettingRow(columns, text));
    const failure = await this.saves.saveAsync([
      ...mark,
      Object.isNull(text)
        ? new ShellChange(Resources.resetSettingStatement, ...columns.values)
        : new ShellChange(Resources.writeSettingStatement, ...columns.values, text)
    ], ShellSaveKind.Kept);
    if (values.settle(key, pending, Object.isNull(failure)))
      onReverted();
    return failure;
  }

  private async saveScopeParentAsync(parents: SavedRows<ScopeParent | null>, scope: SettingScope, parent: SettingScope | null): Promise<string | null> {
    const key = SettingsTable.nameOf(scope.name.text, scope.id);
    const pending = parents.set(key, Object.isNull(parent) ? null : new ScopeParent(parent.name.text, parent.id));
    const failure = await this.saves.saveAsync([Object.isNull(parent)
      ? new ShellChange(Resources.removeScopeParentStatement, scope.name.text, scope.id)
      : new ShellChange(Resources.writeScopeParentStatement, scope.name.text, scope.id, parent.name.text, parent.id)], ShellSaveKind.Kept);
    parents.settle(key, pending, Object.isNull(failure));
    return failure;
  }

  private async removeValuesAndParentAsync(values: SavedRows<SettingRow>, parents: SavedRows<ScopeParent | null>, scope: SettingScope): Promise<string | null> {
    const key = SettingsTable.nameOf(scope.name.text, scope.id);
    const removed = values.list().filter(t => t.columns.scopeName === scope.name.text && t.columns.scopeId === scope.id).map(t => {
      const name = SettingsTable.keyOf(t.columns);
      return [name, values.set(name, new SettingRow(t.columns, null))] as const;
    });
    const parent = parents.set(key, null);
    const failure = await this.saves.saveAsync([
      new ShellChange(Resources.removeScopeValuesStatement, scope.name.text, scope.id),
      new ShellChange(Resources.removeScopeParentStatement, scope.name.text, scope.id)
    ], ShellSaveKind.Kept);
    for (const [name, pending] of removed)
      values.settle(name, pending, Object.isNull(failure));
    parents.settle(key, parent, Object.isNull(failure));
    return failure;
  }

  private static markOf(columns: SettingColumns, same: readonly (string | null)[]): ShellChange {
    return new ShellChange(Resources.markSettingStatement, columns.name, columns.device, randomUUID(), JSON.stringify(same), columns.name, columns.device);
  }

  private static keyOf(columns: SettingColumns): string {
    return JSON.stringify(columns.values);
  }

  private static nameOf(scopeName: string, scopeId: string): string {
    return JSON.stringify([scopeName, scopeId]);
  }
}
