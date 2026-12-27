/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */


import type { SQLInputValue, SQLOutputValue, StatementResultingChanges } from "node:sqlite";

import type { IBackgroundSaves } from "./i-background-saves.js";

export interface IModuleDatabase {
  read(statement: string, ...values: SQLInputValue[]): Record<string, SQLOutputValue> | undefined;

  readAll(statement: string, ...values: SQLInputValue[]): Record<string, SQLOutputValue>[];

  run(statement: string, ...values: SQLInputValue[]): StatementResultingChanges;

  readAllAsync?(statement: string, values?: readonly SQLInputValue[], signal?: AbortSignal): Promise<Record<string, SQLOutputValue>[]>;

  transaction<T>(action: () => T & ([T] extends [PromiseLike<unknown>] ? never : unknown)): T;

  reclaimSpaceAsync(): Promise<void>;

  readonly backgroundSaves?: IBackgroundSaves;

  readonly restoredFrom?: Date | null;

  settleRestored?(): void;

  findRestorableAsync?(): Promise<Date | null>;

  findCheckedBackupAsync?(): Promise<Date | null>;

  addFunction?(name: string, action: (...values: SQLOutputValue[]) => SQLInputValue): void;
}
