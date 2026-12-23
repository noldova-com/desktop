/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IModuleDatabase } from "../../interfaces/i-module-database.js";
import { Resources } from "../../resources.js";

export class ProcessRecordIds {
  private static readonly shared: WeakMap<IModuleDatabase, ProcessRecordIds> = new WeakMap();

  private last: number = 0;

  private constructor(database: IModuleDatabase) {
    this.skip(database.readAll(Resources.readLastOwnedProcessStatement).map(t => Number(t[Resources.idColumn])));
  }

  public static of(database: IModuleDatabase): ProcessRecordIds {
    const ids = ProcessRecordIds.shared.get(database) ?? new ProcessRecordIds(database);
    ProcessRecordIds.shared.set(database, ids);
    return ids;
  }

  public next(): number {
    return ++this.last;
  }

  public skip(ids: readonly number[]): void {
    this.last = Math.max(this.last, ...ids);
  }
}
