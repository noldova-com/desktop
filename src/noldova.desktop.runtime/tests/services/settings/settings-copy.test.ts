/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync, readdirSync, statSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { DataDirectory } from "../../../src/services/data-directory/data-directory.js";
import { ShellDatabase } from "../../../src/services/database/shell-database.js";
import { ShellMigrations } from "../../../src/services/database/shell-migrations.js";
import { OwnershipLock } from "../../../src/services/ownership/ownership-lock.js";
import { SettingsCopy } from "../../../src/services/settings/settings-copy.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class SettingsCopyTests {
  private static readonly PERSON: readonly string[] = [
    "INSERT INTO setting_values (name, scope_name, scope_id, device, value) VALUES ('desktop.theme', '', '', '', '\"dark\"')",
    "INSERT INTO setting_values (name, scope_name, scope_id, device, value) VALUES ('desktop.opacity', '', '', 'device-1', '0.9')",
    "INSERT INTO setting_values (name, scope_name, scope_id, device, value) VALUES ('terminal.fontSize', 'workspace', 'w1', '', '14')",
    "INSERT INTO setting_scopes (scope_name, scope_id, parent_name, parent_id) VALUES ('workspace', 'w1', '', '')",
    "INSERT INTO window_states (device, window, bounds, layout) VALUES ('device-1', 'main', '{\"x\":1}', NULL)",
    "INSERT INTO recent_commands (device, id, used) VALUES ('device-1', 'desktop.newWindow', 1)"
  ];

  @TestMethod
  public async copiesEverySettingValueAndScopeParentAndNothingElse(): Promise<void> {
    await using person = await TemporaryFolderFixture.createAsync();
    await using own = await TemporaryFolderFixture.createAsync();
    await SettingsCopyTests.seedAsync(new DataDirectory(person.path), SettingsCopyTests.PERSON);
    const diagnostics = new TextOutputFixture();
    const lock = OwnershipLock.acquire(new DataDirectory(own.path));
    try {
      using database = await ShellDatabase.openAsync(lock, ShellMigrations.all);

      const count = await SettingsCopy.copyAsync(database, new DataDirectory(person.path), new DataDirectory(own.path), diagnostics);

      Assert.areEqual(3, count);
      Assert.areEqual(JSON.stringify([
        { name: "desktop.opacity", scope_name: "", scope_id: "", device: "device-1", value: "0.9" },
        { name: "desktop.theme", scope_name: "", scope_id: "", device: "", value: "\"dark\"" },
        { name: "terminal.fontSize", scope_name: "workspace", scope_id: "w1", device: "", value: "14" }
      ]), JSON.stringify(database.readAll("SELECT name, scope_name, scope_id, device, value FROM setting_values ORDER BY name")));
      Assert.areEqual(JSON.stringify([{ scope_name: "workspace", scope_id: "w1", parent_name: "", parent_id: "" }]),
        JSON.stringify(database.readAll("SELECT scope_name, scope_id, parent_name, parent_id FROM setting_scopes")));
      Assert.areEqual("0 0", `${database.readAll("SELECT * FROM window_states").length} ${database.readAll("SELECT * FROM recent_commands").length}`);
      Assert.areEqual(`The runtime started a new data directory with 3 setting values copied from ${person.path}.\n`, diagnostics.text);
    }
    finally {
      lock.release();
    }
  }

  @TestMethod
  public async copiesNothingAndSaysSoWhenTheSourceHasNoShellDatabase(): Promise<void> {
    await using person = await TemporaryFolderFixture.createAsync();
    await using own = await TemporaryFolderFixture.createAsync();
    const diagnostics = new TextOutputFixture();
    const lock = OwnershipLock.acquire(new DataDirectory(own.path));
    try {
      using database = await ShellDatabase.openAsync(lock, ShellMigrations.all);

      Assert.areEqual(0, await SettingsCopy.copyAsync(database, new DataDirectory(person.path), new DataDirectory(own.path), diagnostics));

      Assert.areEqual(0, database.readAll("SELECT * FROM setting_values").length);
      Assert.areEqual(`The runtime started a new data directory with default settings, since ${person.path} holds no settings to copy.\n`, diagnostics.text);
    }
    finally {
      lock.release();
    }
  }

  @TestMethod
  public async readsThePersonsClosedDatabaseThroughACopyThatItRemovesSoThePersonsFolderIsNeverWritten(): Promise<void> {
    await using person = await TemporaryFolderFixture.createAsync();
    await using own = await TemporaryFolderFixture.createAsync();
    await SettingsCopyTests.seedAsync(new DataDirectory(person.path), SettingsCopyTests.PERSON);
    const before = SettingsCopyTests.describe(person.path);
    const lock = OwnershipLock.acquire(new DataDirectory(own.path));
    try {
      using database = await ShellDatabase.openAsync(lock, ShellMigrations.all);

      Assert.areEqual(3, await SettingsCopy.copyAsync(database, new DataDirectory(person.path), new DataDirectory(own.path), new TextOutputFixture()));

      Assert.areEqual(before, SettingsCopyTests.describe(person.path));
      Assert.isFalse(readdirSync(own.path).some(t => t.startsWith("settings-source.sqlite")), JSON.stringify(readdirSync(own.path)));
    }
    finally {
      lock.release();
    }
  }

  @TestMethod
  public async readsTheSettingsTheRunningInstanceHasOnlyInItsWriteAheadLogSoFar(): Promise<void> {
    await using person = await TemporaryFolderFixture.createAsync();
    await using own = await TemporaryFolderFixture.createAsync();
    const source = new DataDirectory(person.path);
    await SettingsCopyTests.seedAsync(source, SettingsCopyTests.PERSON);
    const running = new DatabaseSync(source.shellDatabase);
    const lock = OwnershipLock.acquire(new DataDirectory(own.path));
    try {
      running.exec("INSERT INTO setting_values (name, scope_name, scope_id, device, value) VALUES ('terminal.cursorBlink', '', '', '', 'false')");
      Assert.isTrue(existsSync(`${source.shellDatabase}-wal`), "the running instance's last write is still in its write-ahead log");
      using database = await ShellDatabase.openAsync(lock, ShellMigrations.all);
      const names = readdirSync(person.path).sort();

      Assert.areEqual(4, await SettingsCopy.copyAsync(database, source, new DataDirectory(own.path), new TextOutputFixture()));

      Assert.areEqual(JSON.stringify([{ value: "false" }]), JSON.stringify(database.readAll("SELECT value FROM setting_values WHERE name = 'terminal.cursorBlink'")));
      Assert.areEqual(JSON.stringify(names), JSON.stringify(readdirSync(person.path).sort()));
      Assert.isFalse(readdirSync(own.path).some(t => t.startsWith("settings-source.sqlite")), JSON.stringify(readdirSync(own.path)));
    }
    finally {
      lock.release();
      running.close();
    }
  }

  @TestMethod
  public async readsTheLogAClosedInstanceLeftThroughACopySoThePersonsFolderGetsNoNewFile(): Promise<void> {
    await using person = await TemporaryFolderFixture.createAsync();
    await using own = await TemporaryFolderFixture.createAsync();
    const source = new DataDirectory(person.path);
    const log = `${source.shellDatabase}-wal`;
    await SettingsCopyTests.seedAsync(source, SettingsCopyTests.PERSON);
    const running = new DatabaseSync(source.shellDatabase);
    running.exec("INSERT INTO setting_values (name, scope_name, scope_id, device, value) VALUES ('terminal.cursorBlink', '', '', '', 'false')");
    const written = await readFile(log);
    running.close();
    await writeFile(log, written);
    Assert.areEqual("true false", `${existsSync(log)} ${existsSync(`${source.shellDatabase}-shm`)}`);
    const before = SettingsCopyTests.describe(person.path);
    const lock = OwnershipLock.acquire(new DataDirectory(own.path));
    try {
      using database = await ShellDatabase.openAsync(lock, ShellMigrations.all);

      Assert.areEqual(4, await SettingsCopy.copyAsync(database, source, new DataDirectory(own.path), new TextOutputFixture()));

      Assert.areEqual(before, SettingsCopyTests.describe(person.path));
      Assert.isFalse(readdirSync(own.path).some(t => t.startsWith("settings-source.sqlite")), JSON.stringify(readdirSync(own.path)));
    }
    finally {
      lock.release();
    }
  }

  @TestMethod
  public async copiesNothingAndLogsTheRealErrorAtOnceWhenASourceFileCannotBeCopied(): Promise<void> {
    await using person = await TemporaryFolderFixture.createAsync();
    await using own = await TemporaryFolderFixture.createAsync();
    const source = new DataDirectory(person.path);
    await SettingsCopyTests.seedAsync(source, SettingsCopyTests.PERSON);
    await mkdir(`${source.shellDatabase}-wal`);
    const before = SettingsCopyTests.describe(person.path);
    const diagnostics = new TextOutputFixture();
    const lock = OwnershipLock.acquire(new DataDirectory(own.path));
    try {
      using database = await ShellDatabase.openAsync(lock, ShellMigrations.all);

      Assert.areEqual(0, await SettingsCopy.copyAsync(database, source, new DataDirectory(own.path), diagnostics));

      Assert.areEqual(0, database.readAll("SELECT * FROM setting_values").length);
      Assert.isTrue(diagnostics.text.startsWith(`The runtime started a new data directory with default settings, since it could not read the settings in ${person.path}: Error: E`), diagnostics.text);
      Assert.isFalse(diagnostics.text.includes("ENOENT") || diagnostics.text.includes("changed during"), diagnostics.text);
      Assert.areEqual(before, SettingsCopyTests.describe(person.path));
      Assert.isFalse(readdirSync(own.path).some(t => t.startsWith("settings-source.sqlite")), JSON.stringify(readdirSync(own.path)));
    }
    finally {
      lock.release();
    }
  }

  @TestMethod
  public async copiesNothingAndSaysSoWhenTheRunningInstanceWritesDuringEveryCopy(): Promise<void> {
    await using person = await TemporaryFolderFixture.createAsync();
    await using own = await TemporaryFolderFixture.createAsync();
    const source = new DataDirectory(person.path);
    await SettingsCopyTests.seedAsync(source, SettingsCopyTests.PERSON);
    const running = new DatabaseSync(source.shellDatabase);
    running.exec("PRAGMA wal_autocheckpoint = 0");
    const copied = path.join(own.path, "settings-source.sqlite");
    let writes = 0;
    let isWriting = true;
    const write = (): void => {
      if (!isWriting)
        return;
      if (existsSync(copied)) {
        running.exec(`UPDATE setting_values SET value = '${writes}' WHERE name = 'terminal.fontSize'`);
        writes++;
      }
      setImmediate(write);
    };
    const diagnostics = new TextOutputFixture();
    const lock = OwnershipLock.acquire(new DataDirectory(own.path));
    try {
      using database = await ShellDatabase.openAsync(lock, ShellMigrations.all);
      setImmediate(write);

      Assert.areEqual(0, await SettingsCopy.copyAsync(database, source, new DataDirectory(own.path), diagnostics));

      Assert.areEqual(`The runtime started a new data directory with default settings, since the settings in ${person.path} changed during each of 5 copies.\n`, diagnostics.text);
      Assert.isTrue(writes >= 5, String(writes));
      Assert.areEqual(0, database.readAll("SELECT * FROM setting_values").length);
      Assert.isFalse(readdirSync(own.path).some(t => t.startsWith("settings-source.sqlite")), JSON.stringify(readdirSync(own.path)));
    }
    finally {
      isWriting = false;
      lock.release();
      running.close();
    }
  }

  @TestMethod
  public async copiesNothingAndLogsWhyWhenTheSourceCannotBeRead(): Promise<void> {
    await using person = await TemporaryFolderFixture.createAsync();
    await using own = await TemporaryFolderFixture.createAsync();
    const source = new DataDirectory(person.path);
    await writeFile(source.shellDatabase, "not a database ".repeat(512));
    const diagnostics = new TextOutputFixture();
    const lock = OwnershipLock.acquire(new DataDirectory(own.path));
    try {
      using database = await ShellDatabase.openAsync(lock, ShellMigrations.all);

      Assert.areEqual(0, await SettingsCopy.copyAsync(database, source, new DataDirectory(own.path), diagnostics));

      Assert.areEqual(0, database.readAll("SELECT * FROM setting_values").length);
      Assert.isTrue(diagnostics.text.startsWith(`The runtime started a new data directory with default settings, since it could not read the settings in ${person.path}: Error: `), diagnostics.text);
    }
    finally {
      lock.release();
    }
  }

  private static describe(folder: string): string {
    return readdirSync(folder).sort().map(t => `${t} ${statSync(path.join(folder, t)).size} ${statSync(path.join(folder, t)).mtimeMs}`).join(", ");
  }

  private static async seedAsync(directory: DataDirectory, statements: readonly string[]): Promise<void> {
    const lock = OwnershipLock.acquire(directory);
    try {
      using database = await ShellDatabase.openAsync(lock, ShellMigrations.all);
      for (const statement of statements)
        database.run(statement);
    }
    finally {
      lock.release();
    }
  }
}
