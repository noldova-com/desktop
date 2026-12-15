/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";

import "@noldova/context.core";

import { DatabaseBusyException } from "../../exceptions/database-busy.exception.js";
import { Resources } from "../../resources.js";
import { DatabaseIo } from "./database-io.js";

export class DatabaseSnapshot {
  public readonly connection: DatabaseSync;

  private constructor(connection: DatabaseSync) {
    this.connection = connection;
  }

  public static async openAsync(file: string, waitMilliseconds: number, report: () => void): Promise<DatabaseSnapshot> {
    const connection = DatabaseIo.run(file, () => new DatabaseSync(file, { readOnly: true }));
    try {
      connection.exec(Resources.beginStatement);
      const deadline = performance.now() + waitMilliseconds;
      while (!DatabaseSnapshot.tryRead(connection)) {
        const remaining = deadline - performance.now();
        if (remaining <= 0)
          throw new DatabaseBusyException(file);
        await delay(Math.min(Resources.snapshotRetryPause, remaining));
        report();
      }
    }
    catch (error) {
      connection.close();
      throw DatabaseIo.describe(error, file);
    }
    return new DatabaseSnapshot(connection);
  }

  public close(): void {
    this.connection.close();
  }

  private static tryRead(connection: DatabaseSync): boolean {
    try {
      connection.prepare(Resources.readSchemaStatement).get();
      return true;
    }
    catch (error) {
      if (Object.isObject(error) && Resources.errorCodeField in error && Number(error[Resources.errorCodeField]) % Resources.sqlitePrimaryCodeModulus === Resources.busyErrorCode)
        return false;
      throw error;
    }
  }
}
