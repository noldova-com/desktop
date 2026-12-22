/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { SQLInputValue, SQLOutputValue, StatementResultingChanges } from "node:sqlite";

import type { IModuleDatabase } from "@noldova/desktop.runtime";

export class EarlierModuleDatabaseFixture implements IModuleDatabase {
  public read(_statement: string, ..._values: SQLInputValue[]): Record<string, SQLOutputValue> | undefined {
    return undefined;
  }

  public readAll(_statement: string, ..._values: SQLInputValue[]): Record<string, SQLOutputValue>[] {
    return [];
  }

  public run(_statement: string, ..._values: SQLInputValue[]): StatementResultingChanges {
    return { changes: 0, lastInsertRowid: 0 };
  }

  public transaction<T>(action: () => T & ([T] extends [PromiseLike<unknown>] ? never : unknown)): T {
    return action();
  }

  public async reclaimSpaceAsync(): Promise<void> {
    await Promise.resolve();
  }
}
