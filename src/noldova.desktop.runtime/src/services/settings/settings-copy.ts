/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { copyFileSync, existsSync, rmSync } from "node:fs";
import path from "node:path";
import { DatabaseSync, type SQLOutputValue } from "node:sqlite";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import type { ShellDatabase } from "../database/shell-database.js";
import type { DataDirectory } from "../data-directory/data-directory.js";

export class SettingsCopy {
  public static copy(database: ShellDatabase, source: DataDirectory, target: DataDirectory, diagnostics: Writable): number {
    if (!existsSync(source.shellDatabase)) {
      diagnostics.write(Resources.formatSettingsSourceMissing(source.root));
      return 0;
    }
    let scopes: Record<string, SQLOutputValue>[];
    let values: Record<string, SQLOutputValue>[];
    try {
      [scopes, values] = SettingsCopy.readSnapshot(source.shellDatabase, path.join(target.root, Resources.settingsSourceCopyFileName));
    }
    catch (error) {
      diagnostics.write(Resources.formatSettingsNotCopied(source.root, String(error)));
      return 0;
    }
    database.transaction(() => {
      for (const scope of scopes)
        database.run(Resources.writeScopeParentStatement, ...Object.values(scope));
      for (const value of values)
        database.run(Resources.writeSettingStatement, ...Object.values(value));
    });
    diagnostics.write(Resources.formatSettingsCopied(values.length, source.root));
    return values.length;
  }

  private static readSnapshot(source: string, copy: string): [Record<string, SQLOutputValue>[], Record<string, SQLOutputValue>[]] {
    const log = `${source}${Resources.writeAheadLogSuffix}`;
    if (!existsSync(log)) {
      try {
        copyFileSync(source, copy);
        if (!existsSync(log))
          return SettingsCopy.read(copy, false);
      }
      finally {
        SettingsCopy.removeFiles(copy);
      }
    }
    return SettingsCopy.read(source, true);
  }

  private static read(file: string, readOnly: boolean): [Record<string, SQLOutputValue>[], Record<string, SQLOutputValue>[]] {
    const reader = new DatabaseSync(file, { readOnly, timeout: Resources.databaseBusyTimeout });
    try {
      reader.exec(Resources.beginStatement);
      const scopes = reader.prepare(Resources.readAllScopeParentsStatement).all();
      const values = reader.prepare(Resources.readAllSettingValuesStatement).all();
      reader.exec(Resources.commitStatement);
      return [scopes, values];
    }
    finally {
      reader.close();
    }
  }

  private static removeFiles(copy: string): void {
    for (const suffix of Resources.databaseFileSuffixes)
      rmSync(`${copy}${suffix}`, { force: true });
  }
}
