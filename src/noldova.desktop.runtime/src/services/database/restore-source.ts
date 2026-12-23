/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { createReadStream, lstatSync } from "node:fs";
import { open } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { pipeline } from "node:stream/promises";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { BackupVerificationException } from "../../exceptions/backup-verification.exception.js";
import { RuntimeException } from "../../exceptions/runtime.exception.js";
import type { IRestoreSource } from "../../interfaces/i-restore-source.js";
import type { Migration } from "../../models/migration.js";
import { Resources } from "../../resources.js";
import { FileFlush } from "../files/file-flush.js";
import { BackupFileName } from "./backup-file-name.js";
import { BackupGuard } from "./backup-guard.js";
import { BackupHold } from "./backup-hold.js";
import { BackupSpace } from "./backup-space.js";
import { DatabaseIo } from "./database-io.js";
import { MigrationHistory } from "./migration-history.js";
import { RestoreMark } from "./restore-mark.js";
import { RestoreSources } from "./restore-sources.js";

export class RestoreSource implements IRestoreSource {
  private readonly owner: string;
  private readonly backupsFolder: string;
  private readonly folder: string;
  private readonly migrations: readonly Migration[];
  private readonly verifyAsync: (file: string) => Promise<string | null>;

  public constructor(owner: string, backupsFolder: string, folder: string, migrations: readonly Migration[],
    verifyAsync: (file: string) => Promise<string | null>) {
    this.owner = owner;
    this.backupsFolder = backupsFolder;
    this.folder = folder;
    this.migrations = migrations;
    this.verifyAsync = verifyAsync;
  }

  public protectAsync(backup: string): Promise<void> {
    return RestoreSources.markAsync(this.locate(backup), Resources.formatTimestamp(new Date()));
  }

  public requireSpaceAsync(backup: string): Promise<void> {
    return BackupSpace.requireAsync(this.locate(backup), this.folder);
  }

  public async fillAsync(backup: string, copy: string, origin: string): Promise<void> {
    const guard = await BackupGuard.holdAsync(this.backupsFolder);
    try {
      const handle = await open(copy, Resources.existingWriteFlag);
      try {
        if (RestoreMark.originOf(await handle.stat({ bigint: true })) !== origin)
          throw new RuntimeException(Resources.restoredCopyUnknown);
        await pipeline(createReadStream(this.locate(backup)), handle.createWriteStream({ start: 0 }));
      }
      finally {
        await handle.close();
      }
    }
    finally {
      guard.release();
    }
    const madeAt = BackupFileName.parseStamp(String(Resources.backupStampPattern.exec(backup)?.[1]));
    DatabaseIo.run(copy, () => this.mark(copy, origin, madeAt));
    await FileFlush.flushAsync(copy);
  }

  public async checkAsync(file: string): Promise<void> {
    DatabaseIo.run(file, () => {
      const connection = new DatabaseSync(file, { readOnly: true });
      try {
        this.requireHistory(connection);
      }
      finally {
        connection.close();
      }
    });
    const problem = await this.verifyAsync(file);
    if (!Object.isNull(problem))
      throw new BackupVerificationException(new ExceptionOptions(problem));
  }

  public releaseAsync(backup: string): Promise<void> {
    return BackupHold.releaseAsync(this.locate(backup));
  }

  private mark(copy: string, origin: string, madeAt: Date): void {
    RestoreSource.requireOwn(copy, origin);
    if (Resources.databaseFileSuffixes.some(t => t.length > 0 && !Object.isUndefined(lstatSync(`${copy}${t}`, { throwIfNoEntry: false }))))
      throw new RuntimeException(Resources.restoredCopyUnknown);
    const connection = new DatabaseSync(copy);
    try {
      this.requireHistory(connection);
      RestoreSource.requireOwn(copy, origin);
      connection.exec(Resources.rollbackJournalStatement);
      connection.exec(Resources.memoryJournalStatement);
      connection.exec(Resources.createRestoredStatement);
      connection.exec(Resources.clearRestoredStatement);
      connection.prepare(Resources.insertRestoredStatement).run(madeAt.toISOString());
    }
    finally {
      connection.close();
    }
  }

  private static requireOwn(copy: string, origin: string): void {
    const status = lstatSync(copy, { bigint: true, throwIfNoEntry: false });
    if (Object.isUndefined(status) || RestoreMark.originOf(status) !== origin)
      throw new RuntimeException(Resources.restoredCopyUnknown);
  }

  private requireHistory(connection: DatabaseSync): void {
    const applied = MigrationHistory.read(connection, Resources.formatModuleDatabaseName(this.owner), this.migrations);
    if (Object.isNull(applied) || (applied.length === 0 && this.migrations.length > 0))
      throw new BackupVerificationException(new ExceptionOptions(Resources.restoredCopyEmpty));
  }

  private locate(backup: string): string {
    return path.join(this.backupsFolder, backup);
  }
}
