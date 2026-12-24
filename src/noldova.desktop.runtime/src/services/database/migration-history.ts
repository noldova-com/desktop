/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { DatabaseSync } from "node:sqlite";

import "@noldova/context.core";

import { UnknownSchemaFailure } from "../../enums/unknown-schema-failure.js";
import { UnknownSchemaException } from "../../exceptions/unknown-schema.exception.js";
import type { Migration } from "../../models/migration.js";
import { Resources } from "../../resources.js";

export class MigrationHistory {
  public static prepare(connection: DatabaseSync, name: string, migrations: readonly Migration[]): readonly string[] {
    const applied = MigrationHistory.read(connection, name, migrations);
    if (!Object.isNull(applied))
      return applied;
    if (MigrationHistory.listTables(connection).length > 0)
      throw new UnknownSchemaException(UnknownSchemaFailure.TablesWithoutHistory, name);
    connection.exec(Resources.createHistoryStatement);
    return [];
  }

  public static read(connection: DatabaseSync, name: string, migrations: readonly Migration[]): readonly string[] | null {
    if (!MigrationHistory.listTables(connection).includes(Resources.historyTableName))
      return null;
    const history = connection.prepare(Resources.readHistoryStatement).all();
    if (history.length > migrations.length)
      throw new UnknownSchemaException(UnknownSchemaFailure.HistoryNewer, name);
    const known = migrations.map(t => t.id);
    if (!history.every((t, index) => t[Resources.positionColumn] === index + 1 && t[Resources.idColumn] === known[index]))
      throw new UnknownSchemaException(UnknownSchemaFailure.HistoryNotRecognized, name);
    return known.slice(0, history.length);
  }

  private static listTables(connection: DatabaseSync): readonly unknown[] {
    return connection.prepare(Resources.readTablesStatement).all().map(t => t[Resources.nameColumn]);
  }
}
