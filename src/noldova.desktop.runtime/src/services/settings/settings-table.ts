/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import "@noldova/context.core";
import { QualifiedName, SettingScope } from "@noldova/desktop.protocol";

import { ShellSaveKind } from "../../enums/shell-save-kind.js";
import type { IShellSaves } from "../../interfaces/i-shell-saves.js";
import { SavedRows } from "../../models/saved-rows.js";
import { ScopeParent } from "../../models/scope-parent.js";
import { SettingColumns } from "../../models/setting-columns.js";
import { SettingRow } from "../../models/setting-row.js";
import { ShellChange } from "../../models/shell-change.js";
import { Resources } from "../../resources.js";
import type { ShellDatabase } from "../database/shell-database.js";
import { ShellTable } from "../database/shell-table.js";

export class SettingsTable {
  private readonly saves: IShellSaves;
  private readonly values: ShellTable<SavedRows<SettingRow>>;
  private readonly parents: ShellTable<SavedRows<ScopeParent | null>>;

  public constructor(database: ShellDatabase, diagnostics: Writable) {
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

  public readDevices(name: string): readonly SettingRow[] {
    return this.values.value.list().filter(t =>
      t.columns.name === name && t.columns.scopeName === Resources.applicationScope && t.columns.scopeId === Resources.applicationScope && t.columns.device !== Resources.sharedDevice);
  }

  public parentOf(scope: SettingScope): SettingScope | null {
    const parent = this.parents.value.find(SettingsTable.nameOf(scope.name.text, scope.id)) ?? null;
    return Object.isNull(parent) ? null : new SettingScope(QualifiedName.parse(parent.name), parent.id);
  }

  public saveAsync(rows: readonly SettingRow[], onReverted: () => void): Promise<string | null> {
    return this.saveValuesAsync(this.values.value, rows, onReverted);
  }

  public saveParentAsync(scope: SettingScope, parent: SettingScope | null): Promise<string | null> {
    return this.saveScopeParentAsync(this.parents.value, scope, parent);
  }

  public removeScopeAsync(scope: SettingScope): Promise<string | null> {
    return this.removeValuesAndParentAsync(this.values.value, this.parents.value, scope);
  }

  private async saveValuesAsync(values: SavedRows<SettingRow>, rows: readonly SettingRow[], onReverted: () => void): Promise<string | null> {
    const pending = rows.map(row => {
      const key = SettingsTable.keyOf(row.columns);
      return [key, values.set(key, row)] as const;
    });
    const failure = await this.saves.saveAsync(rows.map(row => Object.isNull(row.text)
      ? new ShellChange(Resources.resetSettingStatement, ...row.columns.values)
      : new ShellChange(Resources.writeSettingStatement, ...row.columns.values, row.text)), ShellSaveKind.Kept);
    const reverted = pending.map(([key, change]) => values.settle(key, change, Object.isNull(failure)));
    if (reverted.includes(true))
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

  private static keyOf(columns: SettingColumns): string {
    return JSON.stringify(columns.values);
  }

  private static nameOf(scopeName: string, scopeId: string): string {
    return JSON.stringify([scopeName, scopeId]);
  }
}
