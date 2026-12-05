/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync, rmSync, statSync } from "node:fs";
import { copyFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync, type SQLOutputValue } from "node:sqlite";
import type { Writable } from "node:stream";
import { setTimeout } from "node:timers/promises";

import "@noldova/context.core";

import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";
import type { ShellDatabase } from "../database/shell-database.js";
import type { DataDirectory } from "../data-directory/data-directory.js";

export class SettingsCopy {
  public static async copyAsync(database: ShellDatabase, source: DataDirectory, target: DataDirectory, diagnostics: Writable): Promise<number> {
    if (!existsSync(source.shellDatabase)) {
      diagnostics.write(Resources.formatSettingsSourceMissing(source.root));
      return 0;
    }
    let snapshot: [Record<string, SQLOutputValue>[], Record<string, SQLOutputValue>[]] | null;
    try {
      snapshot = await SettingsCopy.readSnapshotAsync(source.shellDatabase, path.join(target.root, Resources.settingsSourceCopyFileName));
    }
    catch (error) {
      diagnostics.write(Resources.formatSettingsNotCopied(source.root, String(error)));
      return 0;
    }
    if (Object.isNull(snapshot)) {
      diagnostics.write(Resources.formatSettingsSourceChanging(source.root, Resources.settingsCopyAttempts));
      return 0;
    }
    const [scopes, values] = snapshot;
    database.transaction(() => {
      for (const scope of scopes)
        database.run(Resources.writeScopeParentStatement, ...Object.values(scope));
      for (const value of values)
        database.run(Resources.writeSettingStatement, ...Object.values(value));
    });
    diagnostics.write(Resources.formatSettingsCopied(values.length, source.root));
    return values.length;
  }

  private static async readSnapshotAsync(source: string, copy: string): Promise<[Record<string, SQLOutputValue>[], Record<string, SQLOutputValue>[]] | null> {
    for (let attempt = 0; attempt < Resources.settingsCopyAttempts; attempt++) {
      if (attempt > 0)
        await setTimeout(Resources.settingsCopyRetryDelay);
      try {
        if (await SettingsCopy.copyUnchangedAsync(source, copy))
          return SettingsCopy.read(copy);
      }
      finally {
        SettingsCopy.removeFiles(copy);
      }
    }
    return null;
  }

  private static async copyUnchangedAsync(source: string, copy: string): Promise<boolean> {
    const log = `${source}${Resources.writeAheadLogSuffix}`;
    SettingsCopy.removeFiles(copy);
    const before = SettingsCopy.stamp(source, log);
    await SettingsCopy.copyPresentAsync(source, copy);
    await SettingsCopy.copyPresentAsync(log, `${copy}${Resources.writeAheadLogSuffix}`);
    return SettingsCopy.stamp(source, log) === before;
  }

  private static async copyPresentAsync(from: string, to: string): Promise<void> {
    try {
      await copyFile(from, to);
    }
    catch (error) {
      SystemErrorCode.expect(error, Resources.missingFileErrorCode);
    }
  }

  private static stamp(...files: string[]): string {
    return files.map(t => statSync(t, { throwIfNoEntry: false })).map(t => Object.isUndefined(t) ? String.empty : `${t.size} ${t.mtimeMs}`).join(Resources.stampSeparator);
  }

  private static read(file: string): [Record<string, SQLOutputValue>[], Record<string, SQLOutputValue>[]] {
    const reader = new DatabaseSync(file, { timeout: Resources.databaseBusyTimeout });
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
