/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import "@noldova/context.core";
import { RecentCommands, type RecentCommandUse } from "@noldova/desktop.protocol";

import { ShellSaveKind } from "../../enums/shell-save-kind.js";
import type { IShellSaves } from "../../interfaces/i-shell-saves.js";
import { ShellChange } from "../../models/shell-change.js";
import { Resources } from "../../resources.js";
import type { ShellDatabase } from "../database/shell-database.js";
import { ShellTable } from "../database/shell-table.js";

export class RecentCommandsStore {
  private readonly saves: IShellSaves;
  private readonly diagnostics: Writable;
  private readonly commands: ShellTable<Map<string, readonly string[]>>;

  public constructor(database: ShellDatabase, diagnostics: Writable) {
    this.saves = database.shellSaves;
    this.diagnostics = diagnostics;
    this.commands = new ShellTable(Resources.recentCommandsTable, () => {
      const rows = database.readAll(Resources.readRecentCommandsStatement);
      return new Map([...Map.groupBy(rows, t => String(t[Resources.deviceColumn]))].map(([device, uses]) => [device, uses.map(t => String(t[Resources.idColumn]))] as const));
    }, diagnostics);
  }

  public read(device: string): RecentCommands {
    return new RecentCommands(this.readIds(device));
  }

  public record(use: RecentCommandUse): RecentCommands {
    const ids = [use.id, ...this.readIds(use.device).filter(t => t !== use.id)].slice(0, Resources.maximumRecentCommands);
    this.commands.value.set(use.device, ids);
    void this.saveAsync(use);
    return new RecentCommands(ids, use.device);
  }

  private async saveAsync(use: RecentCommandUse): Promise<void> {
    const failure = await this.saves.saveAsync([
      new ShellChange(Resources.recordRecentCommandStatement, use.device, use.id),
      new ShellChange(Resources.trimRecentCommandsStatement, use.device, Resources.maximumRecentCommands)
    ], ShellSaveKind.State);
    if (!Object.isNull(failure))
      this.diagnostics.write(Resources.formatRecentCommandNotSaved(use.id, failure));
  }

  private readIds(device: string): readonly string[] {
    return this.commands.value.get(device) ?? [];
  }
}
