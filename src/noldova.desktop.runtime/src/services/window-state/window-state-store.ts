/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { SQLInputValue } from "node:sqlite";
import type { Writable } from "node:stream";

import "@noldova/context.core";
import { JsonReader, type JsonObject } from "@noldova/context.json";
import type { WindowStateKey } from "@noldova/desktop.protocol";

import { WindowStateKind } from "../../enums/window-state-kind.js";
import { PendingWindowState } from "../../models/pending-window-state.js";
import { Resources } from "../../resources.js";
import type { ShellDatabase } from "../database/shell-database.js";
import type { WindowStateWriter } from "./window-state-writer.js";

export class WindowStateStore implements AsyncDisposable {
  private readonly database: ShellDatabase;
  private readonly writer: WindowStateWriter;
  private readonly diagnostics: Writable;
  private readonly pending: Map<string, PendingWindowState> = new Map();

  public constructor(database: ShellDatabase, writer: WindowStateWriter, diagnostics: Writable) {
    this.database = database;
    this.writer = writer;
    this.diagnostics = diagnostics;
  }

  public read(kind: WindowStateKind, key: WindowStateKey): JsonObject | null {
    const pending = this.pending.get(WindowStateStore.nameOf(kind, key));
    const text = Object.isUndefined(pending)
      ? this.database.read(Resources.formatReadWindowState(kind), key.device, key.window)?.[Resources.valueColumn]
      : pending.text;
    return Object.isString(text) ? JsonReader.parse(text).toJson() : null;
  }

  public write(kind: WindowStateKind, key: WindowStateKey, value: JsonObject): void {
    const text = JSON.stringify(value);
    this.save(key, [kind], text, Resources.formatWriteWindowState(kind), [key.device, key.window, text]);
  }

  public forget(key: WindowStateKey): void {
    this.save(key, Object.values(WindowStateKind), null, Resources.forgetWindowStateStatement, [key.device, key.window]);
  }

  public [Symbol.asyncDispose](): Promise<void> {
    return this.writer[Symbol.asyncDispose]();
  }

  private save(key: WindowStateKey, kinds: readonly WindowStateKind[], text: string | null, statement: string, values: readonly SQLInputValue[]): void {
    const state = new PendingWindowState(text);
    const names = kinds.map(t => WindowStateStore.nameOf(t, key));
    for (const name of names)
      this.pending.set(name, state);
    void this.writer.runAsync(statement, values).then(failure => {
      for (const name of names)
        if (this.pending.get(name) === state)
          this.pending.delete(name);
      if (!Object.isNull(failure))
        this.diagnostics.write(Resources.formatWindowStateNotSaved(key.window, failure));
    });
  }

  private static nameOf(kind: WindowStateKind, key: WindowStateKey): string {
    return JSON.stringify([kind, key.device, key.window]);
  }
}
