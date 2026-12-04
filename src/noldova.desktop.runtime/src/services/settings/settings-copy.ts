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
    const copy = path.join(target.root, Resources.settingsSourceCopyFileName);
    try {
      SettingsCopy.copyFiles(source.shellDatabase, copy);
      const reader = new DatabaseSync(copy, { timeout: Resources.databaseBusyTimeout });
      try {
        reader.exec(Resources.beginStatement);
        scopes = reader.prepare(Resources.readAllScopeParentsStatement).all();
        values = reader.prepare(Resources.readAllSettingValuesStatement).all();
        reader.exec(Resources.commitStatement);
      }
      finally {
        reader.close();
      }
    }
    catch (error) {
      diagnostics.write(Resources.formatSettingsNotCopied(source.root, String(error)));
      return 0;
    }
    finally {
      SettingsCopy.removeFiles(copy);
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

  private static copyFiles(source: string, copy: string): void {
    SettingsCopy.removeFiles(copy);
    copyFileSync(source, copy);
    const log = `${source}${Resources.writeAheadLogSuffix}`;
    if (existsSync(log))
      copyFileSync(log, `${copy}${Resources.writeAheadLogSuffix}`);
  }

  private static removeFiles(copy: string): void {
    for (const suffix of Resources.databaseFileSuffixes)
      rmSync(`${copy}${suffix}`, { force: true });
  }
}
