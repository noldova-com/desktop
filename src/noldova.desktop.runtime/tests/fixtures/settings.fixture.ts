/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { QualifiedName, SettingDefinition } from "@noldova/desktop.protocol";
import {
  DataDirectory, OwnershipLock, ProcessSettings, ProcessSupervisor, SettingsService, ShellDatabase, ShellMigrations
} from "@noldova/desktop.runtime";

import { TemporaryFolderFixture } from "../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "./text-output.fixture.js";

export class SettingsFixture implements AsyncDisposable {
  public static readonly PROCESS_LIMITS: ProcessSettings = new ProcessSettings(3_500, 2_000);
  public readonly service: SettingsService;
  public readonly database: ShellDatabase;
  public readonly diagnostics: TextOutputFixture;
  public readonly processes: ProcessSupervisor;
  private readonly folder: TemporaryFolderFixture;
  private readonly lock: OwnershipLock;

  private constructor(
    folder: TemporaryFolderFixture, lock: OwnershipLock, database: ShellDatabase, diagnostics: TextOutputFixture, definitions: readonly SettingDefinition[],
    processSettings: ProcessSettings, hidden: readonly QualifiedName[], fixed: readonly QualifiedName[]) {
    this.folder = folder;
    this.lock = lock;
    this.database = database;
    this.diagnostics = diagnostics;
    this.service = new SettingsService(database, definitions, diagnostics, hidden, fixed);
    this.processes = ProcessSupervisor.create(database, process.platform, process.env, diagnostics, processSettings);
  }

  public static async createAsync(
    definitions: readonly SettingDefinition[] = [], processSettings: ProcessSettings = SettingsFixture.PROCESS_LIMITS,
    hidden: readonly QualifiedName[] = [], fixed: readonly QualifiedName[] = []): Promise<SettingsFixture> {
    const folder = await TemporaryFolderFixture.createAsync();
    const lock = OwnershipLock.acquire(new DataDirectory(folder.path));
    const database = await ShellDatabase.openAsync(lock, ShellMigrations.all);
    return new SettingsFixture(folder, lock, database, new TextOutputFixture(), definitions, processSettings, hidden, fixed);
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await this.database.shellSaves.endAsync();
    this.database.close();
    this.lock.release();
    await this.folder[Symbol.asyncDispose]();
  }
}
