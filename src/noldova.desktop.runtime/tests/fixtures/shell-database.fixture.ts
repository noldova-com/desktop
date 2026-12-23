/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DataDirectory } from "../../src/services/data-directory/data-directory.js";
import { ShellDatabase } from "../../src/services/database/shell-database.js";
import { ShellMigrations } from "../../src/services/database/shell-migrations.js";
import { OwnershipLock } from "../../src/services/ownership/ownership-lock.js";
import { TemporaryFolderFixture } from "../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "./text-output.fixture.js";

export class ShellDatabaseFixture implements AsyncDisposable {
  public readonly database: ShellDatabase;
  public readonly diagnostics: TextOutputFixture = new TextOutputFixture();
  private readonly folder: TemporaryFolderFixture;
  private readonly lock: OwnershipLock;

  private constructor(folder: TemporaryFolderFixture, lock: OwnershipLock, database: ShellDatabase) {
    this.folder = folder;
    this.lock = lock;
    this.database = database;
  }

  public static async createAsync(): Promise<ShellDatabaseFixture> {
    const folder = await TemporaryFolderFixture.createAsync();
    const lock = OwnershipLock.acquire(new DataDirectory(folder.path));
    const database = await ShellDatabase.openAsync(lock, ShellMigrations.all);
    return new ShellDatabaseFixture(folder, lock, database);
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await this.database.shellSaves.endAsync();
    this.database.close();
    this.lock.release();
    await this.folder[Symbol.asyncDispose]();
  }
}
