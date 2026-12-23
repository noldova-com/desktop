/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readdir, stat } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { Writable } from "node:stream";

import "@noldova/context.core";
import { ArgumentException } from "@noldova/context.exceptions";

import { BackupSpaceException } from "../../exceptions/backup-space.exception.js";
import { BackupNeed } from "../../models/backup-need.js";
import { Resources } from "../../resources.js";
import type { DataDirectory } from "../data-directory/data-directory.js";
import { FilePresence } from "../files/file-presence.js";
import { FolderCreation } from "../files/folder-creation.js";
import { BackupSpace } from "./backup-space.js";
import { DatabaseBackup } from "./database-backup.js";

export class UpdateBackup {
  public static async createAsync(directory: DataDirectory, moment: Date = new Date(), diagnostics: Writable = process.stderr): Promise<readonly string[]> {
    await DatabaseBackup.removeLeftoversAsync(directory.backupsFolder, diagnostics);
    const timestamp = Resources.formatTimestamp(moment);
    const backups: string[] = [];
    for (const [owner, file] of await UpdateBackup.listDatabasesAsync(directory, diagnostics)) {
      const source = new DatabaseSync(file, { readOnly: true });
      let backup: string;
      try {
        backup = await DatabaseBackup.createAsync(
          source,
          directory.backupsFolder,
          Resources.formatUpdateBackupName(owner, timestamp),
          Resources.backupGuardWaitMilliseconds,
          null,
          diagnostics);
      }
      finally {
        source.close();
      }
      backups.push(backup);
    }
    return backups;
  }

  public static async requireSpaceAsync(directories: readonly DataDirectory[]): Promise<void> {
    const drives = new Map<bigint, BackupNeed>();
    for (const directory of directories)
      for (const [, file] of await UpdateBackup.listDatabasesAsync(directory, null)) {
        await FolderCreation.createAsync(directory.backupsFolder);
        const drive = (await stat(directory.backupsFolder, { bigint: true })).dev;
        const need = drives.get(drive) ?? new BackupNeed(file, directory.backupsFolder);
        drives.set(drive, need.add(await BackupSpace.measureNeededAsync(file)));
      }
    for (const need of drives.values()) {
      const free = await BackupSpace.measureFreeAsync(need.folder);
      if (free < need.bytes)
        throw new BackupSpaceException(need.file, need.folder, need.bytes, free);
    }
  }

  private static async listDatabasesAsync(directory: DataDirectory, diagnostics: Writable | null): Promise<readonly (readonly [string, string])[]> {
    const modules = (await FilePresence.unlessMissingAsync(readdir(directory.modulesFolder, { withFileTypes: true })) ?? []).filter(t => t.isDirectory()).map(t => t.name).sort();
    const databases = [
      [Resources.reservedModuleId, directory.shellDatabase] as const,
      ...modules.flatMap(t => UpdateBackup.locateModuleDatabase(directory, t, diagnostics))
    ];
    const found: (readonly [string, string])[] = [];
    for (const database of databases) {
      if (await FilePresence.existsAsync(database[1]))
        found.push(database);
    }
    return found;
  }

  private static locateModuleDatabase(directory: DataDirectory, id: string, diagnostics: Writable | null): readonly (readonly [string, string])[] {
    try {
      return [[id, directory.locateModuleDatabase(id)]];
    }
    catch (error) {
      if (!(error instanceof ArgumentException))
        throw error;
      diagnostics?.write(Resources.formatModuleFolderSkipped(path.join(directory.modulesFolder, id)));
      return [];
    }
  }
}
