/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import "@noldova/context.core";
import { JsonReader, type JsonObject } from "@noldova/context.json";
import type { WindowStateKey } from "@noldova/desktop.protocol";

import { WindowStateKind } from "../../enums/window-state-kind.js";
import { ShellSaveKind } from "../../enums/shell-save-kind.js";
import type { IShellSaves } from "../../interfaces/i-shell-saves.js";
import { SavedRows } from "../../models/saved-rows.js";
import { ShellChange } from "../../models/shell-change.js";
import { Resources } from "../../resources.js";
import type { ShellDatabase } from "../database/shell-database.js";
import { ShellTable } from "../database/shell-table.js";

export class WindowStateStore implements AsyncDisposable {
  private readonly saves: IShellSaves;
  private readonly diagnostics: Writable;
  private readonly states: ShellTable<SavedRows<string | null>>;

  public constructor(database: ShellDatabase, diagnostics: Writable) {
    this.saves = database.shellSaves;
    this.diagnostics = diagnostics;
    this.states = new ShellTable(Resources.windowStatesTable, () => new SavedRows(database.readAll(Resources.readWindowStatesStatement).flatMap(t => {
      const device = String(t[Resources.deviceColumn]);
      const window = String(t[Resources.windowColumn]);
      return Object.values(WindowStateKind).map(u => {
        const text = t[Resources.windowStateColumns[u]];
        return [WindowStateStore.nameOf(u, device, window), Object.isString(text) ? text : null] as const;
      });
    })), diagnostics);
  }

  public read(kind: WindowStateKind, key: WindowStateKey): JsonObject | null {
    const text = this.states.value.find(WindowStateStore.nameOf(kind, key.device, key.window));
    return Object.isString(text) ? JsonReader.parse(text).toJson() : null;
  }

  public write(kind: WindowStateKind, key: WindowStateKey, value: JsonObject): void {
    const text = JSON.stringify(value);
    this.save(key, [kind], text, new ShellChange(Resources.formatWriteWindowState(kind), key.device, key.window, text));
  }

  public forget(key: WindowStateKey): void {
    this.save(key, Object.values(WindowStateKind), null, new ShellChange(Resources.forgetWindowStateStatement, key.device, key.window));
  }

  public [Symbol.asyncDispose](): Promise<void> {
    return this.saves.finishAsync();
  }

  private save(key: WindowStateKey, kinds: readonly WindowStateKind[], text: string | null, change: ShellChange): void {
    const states = this.states.value;
    const pending = kinds.map(t => WindowStateStore.nameOf(t, key.device, key.window)).map(t => [t, states.set(t, text)] as const);
    void this.saves.saveAsync([change], ShellSaveKind.State).then(failure => {
      for (const [name, state] of pending)
        states.settle(name, state, Object.isNull(failure));
      if (!Object.isNull(failure))
        this.diagnostics.write(Resources.formatWindowStateNotSaved(key.window, failure));
    });
  }

  private static nameOf(kind: WindowStateKind, device: string, window: string): string {
    return JSON.stringify([kind, device, window]);
  }
}
