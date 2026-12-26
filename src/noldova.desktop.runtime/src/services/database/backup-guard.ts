/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { RuntimeException } from "../../exceptions/runtime.exception.js";
import { FolderCreation } from "../files/folder-creation.js";
import { Resources } from "../../resources.js";
import { DatabaseDamage } from "./database-damage.js";
import { DatabaseIo } from "./database-io.js";

export class BackupGuard implements Disposable {
  private connection: DatabaseSync | null;

  private constructor(connection: DatabaseSync) {
    this.connection = connection;
  }

  public static async holdAsync(folder: string, waitMilliseconds: number = Resources.backupGuardWaitMilliseconds): Promise<BackupGuard> {
    const connection = await BackupGuard.openAsync(folder, waitMilliseconds);
    try {
      connection.exec(Resources.beginStatement);
      connection.prepare(Resources.readSchemaStatement).get();
    }
    catch (error) {
      connection.close();
      throw BackupGuard.describe(error, BackupGuard.locate(folder));
    }
    return new BackupGuard(connection);
  }

  public static async holdWhenFreeAsync(folder: string): Promise<BackupGuard> {
    for (let attempt = 1; ; attempt++) {
      try {
        return await BackupGuard.holdAsync(folder, 0);
      }
      catch (error) {
        if (attempt >= Resources.replaceAttempts || !BackupGuard.isBusy(error))
          throw error;
      }
      await delay(Resources.replaceRetryDelay);
    }
  }

  public static async holdAloneAsync(folder: string, waitMilliseconds: number = Resources.backupSweepWaitMilliseconds): Promise<BackupGuard | null> {
    const connection = await BackupGuard.openAsync(folder, waitMilliseconds);
    try {
      connection.exec(Resources.acquireOwnershipStatement);
    }
    catch (error) {
      connection.close();
      if (BackupGuard.isBusy(error))
        return null;
      throw BackupGuard.describe(error, BackupGuard.locate(folder));
    }
    return new BackupGuard(connection);
  }

  public get isHeld(): boolean {
    return !Object.isNull(this.connection);
  }

  public release(): void {
    if (Object.isNull(this.connection))
      return;

    this.connection.exec(Resources.rollbackStatement);
    this.connection.close();
    this.connection = null;
  }

  public [Symbol.dispose](): void {
    this.release();
  }

  private static async openAsync(folder: string, timeout: number): Promise<DatabaseSync> {
    await FolderCreation.createAsync(folder);
    const file = BackupGuard.locate(folder);
    return DatabaseIo.run(file, () => new DatabaseSync(file, { timeout }));
  }

  private static locate(folder: string): string {
    return path.join(folder, Resources.backupGuardFileName);
  }

  private static describe(error: unknown, file: string): unknown {
    return Object.isNull(DatabaseDamage.codeOf(error)) ? DatabaseIo.describe(error, file)
      : new RuntimeException(Resources.formatBackupGuardDamaged(file), new ExceptionOptions(error));
  }

  private static isBusy(error: unknown): boolean {
    return Object.isObject(error) && Resources.errorCodeField in error && error[Resources.errorCodeField] === Resources.busyErrorCode;
  }
}
