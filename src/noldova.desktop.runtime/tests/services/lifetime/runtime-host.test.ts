/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawnSync } from "node:child_process";
import { type EventEmitter, once } from "node:events";
import { existsSync, renameSync, writeFileSync } from "node:fs";
import { chmod, copyFile, mkdir, readdir, readFile, rename, rm, stat, symlink, writeFile } from "node:fs/promises";
import { userInfo } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { PassThrough, type Writable } from "node:stream";
import { mock } from "node:test";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import { Assert, Category, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import {
  BuildIdentity, Event, FailureCode, ModuleState, NotificationBroadcast, NotificationState, NotificationsQuery, QualifiedName, Request, Response, SettingKey, SettingValue, ShellMethods, StopPolicy, StopRequest,
  UpdateProcess, WebViewBlockedPorts
} from "@noldova/desktop.protocol";
import {
  AppImageCopyRecord, ChangesNotSavedException, DataDirectory, DataDirectoryOwnedException, DeclarationsUnreadableException, Endpoint, IdleMonitor, type IPermissionRequest, KeyFolderNotPrivateException, Migration,
  ModuleDatabase, OwnershipLock, PermissionDecision, PermissionOption, type PermissionOutcome, ProcessPresence, RuntimeBuild, RuntimeEntry, RuntimeHost, RuntimeLog, RuntimeOptions,
  ServerSettings, ShellDatabase, ShellMigrations, ToolDescriptor, ToolRisk, ToolSession
} from "@noldova/desktop.runtime";

import { DataDirectoryReplacedException } from "../../../src/exceptions/data-directory-replaced.exception.js";
import { OwnershipRecord } from "../../../src/models/ownership-record.js";
import { ProductInfo } from "../../../src/models/product-info.js";
import { OpenedDataDirectory } from "../../../src/services/data-directory/opened-data-directory.js";
import { PrivateFolder } from "../../../src/services/data-directory/private-folder.js";
import { BackupChecks } from "../../../src/services/database/backup-checks.js";
import { BackupDays } from "../../../src/services/database/backup-days.js";
import { BackupRecord } from "../../../src/services/database/backup-record.js";
import { BackupRetention } from "../../../src/services/database/backup-retention.js";
import { DailyBackups } from "../../../src/services/database/daily-backups.js";
import { DatabaseBackup } from "../../../src/services/database/database-backup.js";
import { DatabaseRestore } from "../../../src/services/database/database-restore.js";
import { RestoreRequest } from "../../../src/services/database/restore-request.js";
import { RestoreSource } from "../../../src/services/database/restore-source.js";
import type { UncheckedBackup } from "../../../src/services/database/unchecked-backup.js";
import { LogFile } from "../../../src/services/diagnostics/log-file.js";
import { KeyFolder } from "../../../src/services/discovery/key-folder.js";
import { FilePlace } from "../../../src/services/files/file-place.js";
import { StartProgress } from "../../../src/services/lifetime/start-progress.js";
import { ModuleHost } from "../../../src/services/modules/module-host.js";
import { HeldOwnershipRecord } from "../../../src/services/ownership/held-ownership-record.js";
import { OwnershipPlace } from "../../../src/services/ownership/ownership-place.js";
import { OwnershipRecordFile } from "../../../src/services/ownership/ownership-record-file.js";
import { CorruptDatabaseFixture } from "../../fixtures/corrupt-database.fixture.js";
import { ErrorCodeFixture } from "../../fixtures/error-code.fixture.js";
import { EventAndResponseFixture } from "../../fixtures/event-and-response.fixture.js";
import { FileCloneFixture } from "../../fixtures/file-clone.fixture.js";
import { HeldBackupCheckFixture } from "../../fixtures/held-backup-check.fixture.js";
import { HeldWriterFixture } from "../../fixtures/held-writer.fixture.js";
import { IdleParticipantFixture } from "../../fixtures/idle-participant.fixture.js";
import { ModuleLogFixture } from "../../fixtures/module-log.fixture.js";
import { ModuleSourceFixture } from "../../fixtures/module-source.fixture.js";
import { OpeningPatchFixture } from "../../fixtures/opening-patch.fixture.js";
import { OwnershipRecordFixture } from "../../fixtures/ownership-record.fixture.js";
import { PermissionAnswererFixture } from "../../fixtures/permission-answerer.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { ProcessTableFixture } from "../../fixtures/process-table.fixture.js";
import { ProgramFixture } from "../../fixtures/program.fixture.js";
import { RawConnectionFixture } from "../../fixtures/raw-connection.fixture.js";
import { RawServerFixture } from "../../fixtures/raw-server.fixture.js";
import { RenameRetryFixture } from "../../fixtures/rename-retry.fixture.js";
import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";
import { WindowsProcessApiFixture } from "../../fixtures/windows-process-api.fixture.js";

@TestClass
export class RuntimeHostTests {
  private static readonly START_LOG: string = "start-0f1e2d3c-4b5a-4968-8778-695a4b3c2d1e.log";
  private static readonly PRESENCE: ProcessPresence = ProcessPresence.create(process.platform);
  private static readonly TAKEOVER_PAST_TEST_LIMIT: number = 3_600_000;
  private static readonly LAUNCH_PAST_TEST_LIMIT: number = 3_600_000;
  private static readonly SIX_DAYS: string = "20260902\n20260903\n20260904\n20260905\n20260906\n20260907\n";
  private static readonly OTHER: BuildIdentity = new BuildIdentity(RuntimeBuild.identity.productVersion, BuildIdentity.supportedProtocolVersion, "other-build");
  private static readonly DELETE: ToolDescriptor = new ToolDescriptor({
    name: "notes_delete",
    description: "Deletes a note.",
    inputSchema: { type: "object" },
    risk: { default: ToolRisk.Medium, maximum: ToolRisk.Medium },
    deadline: { default: 2_000, maximum: 5_000 },
    isResumable: true
  }, ["notes_delete"]);
  private static readonly REQUEST: IPermissionRequest = {
    action: "notes.deleteItem",
    title: "Delete the note Plans",
    details: [],
    risk: ToolRisk.Medium,
    options: [PermissionOption.AllowOnce, PermissionOption.DenyAlways]
  };

  @TestMethod
  public publishesItselfAndStopsOnRequest(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const discovery = await fixture.readDiscoveryAsync();

      const { connection, response: answer } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      Assert.isFalse(host.isIdle);
      connection.sendMessages(new Request("main:1", ShellMethods.stop, new StopRequest(StopPolicy.IfIdle).toJson()));

      Assert.areEqual("request", await host.waitForStopAsync());
      Assert.areEqual(process.pid, discovery.processId);
      Assert.areEqual(process.execPath, discovery.executablePath);
      Assert.areEqual(RuntimeBuild.identity.fingerprint, discovery.build);
      Assert.areEqual(host.identity, RuntimeBuild.identity);
      Assert.isFalse(answer.hasFailed);
      Assert.areEqual("{\"kind\":\"Response\",\"id\":\"main:1\",\"payload\":null}", await connection.readTextAsync());
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
      Assert.isFalse(existsSync(fixture.dataDirectory.discoveryFile));
      Assert.isTrue(existsSync(path.join(fixture.dataDirectory.root, "desktop.sqlite")));
    });
  }

  @TestMethod
  public trimsShellAndUpdateBackupsButKeepsMigrationCopiesOfAnAbsentModule(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const folder = fixture.dataDirectory.backupsFolder;
      await mkdir(folder, { recursive: true });
      const removed = ["desktop-before-update-20261001T080910Z.sqlite", "desktop-before-update-20261002T080910Z.sqlite",
        "desktop-before-migration-2-20261001T080910Z.sqlite", "notes-before-update-20261001T080910Z.sqlite", "notes-before-update-20261002T080910Z.sqlite"];
      const kept = ["desktop-before-update-20261003T080910Z.sqlite", "desktop-before-migration-3-20261002T080910Z.sqlite",
        "notes-before-update-20261003T080910Z.sqlite", "notes-before-migration-1-20261001T080910Z.sqlite", "notes-before-migration-1-20261002T080910Z.sqlite"];
      for (const name of [...removed, ...kept]) {
        await writeFile(path.join(folder, name), `SQLite format 3\u0000${name}`);
        await BackupRecord.writeAsync(path.join(folder, name), new TextOutputFixture());
      }

      await fixture.startAsync();

      Assert.areEqual([".backup-guard", ...kept, ...kept.map(t => `${t}-record`), "desktop-before-migration-3-20261002T080910Z.sqlite-days"].sort().join(","),
        (await readdir(folder)).sort().join(","));
    });
  }

  @TestMethod
  public keepsBothTheFailedModulesNewCopyAndCopiesAtOtherPositions(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const first = await fixture.startAsync();
      first.requestStop("test");
      await first.waitForStopAsync();
      (await ModuleDatabase.openAsync(fixture.dataDirectory, "notes", [new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"])])).close();
      const folder = fixture.dataDirectory.backupsFolder;
      await mkdir(folder, { recursive: true });
      const moment = Date.now();
      const older = [0, 1, 2, 3, 4, 5].map(t => `notes-before-migration-3-${new Date(moment + t * 1000).toISOString().replace(/[-:]|\.\d+/g, "")}.sqlite`);
      for (const name of older) {
        await writeFile(path.join(folder, name), `SQLite format 3\u0000${name}`);
        await BackupRecord.writeAsync(path.join(folder, name), new TextOutputFixture());
      }

      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostTests.createFailingMigrationPart())]);
      const second = await fixture.startAsync(30_000, declarations);
      const active = [...second.modules.activeModuleIds].join(",");
      second.requestStop("test");
      await second.waitForStopAsync();

      Assert.areEqual(String.empty, active);
      const made = (await readdir(folder)).filter(t => t.startsWith("notes-before-migration-2-"));
      Assert.areEqual(2, made.length, made.join(","));
      for (const name of older)
        Assert.isTrue(existsSync(path.join(folder, name)));
    });
  }

  @TestMethod
  public keepsTheOriginalBackupUntilTheModuleActivatesAfterFourFailedStarts(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const first = await fixture.startAsync();
      first.requestStop("test");
      await first.waitForStopAsync();
      const directory = fixture.dataDirectory;
      const folder = directory.backupsFolder;
      const initial = new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"]);
      {
        using database = await ModuleDatabase.openAsync(directory, "notes", [initial]);
        database.run("INSERT INTO items VALUES ('original')");
        database.run("CREATE TABLE blocked (id INTEGER) STRICT");
      }
      (await ModuleDatabase.openAsync(directory, "tasks", [initial])).close();
      await mkdir(folder, { recursive: true });
      const older = path.join(folder, "tasks-before-migration-1-20260901T080910Z.sqlite");
      await writeFile(older, "SQLite format 3\u0000older");
      await BackupRecord.writeAsync(older, new TextOutputFixture());
      const part = RuntimeHostTests.createRetryingMigrationPart();
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", part), new ModuleSourceFixture("tasks", part)]);
      const original = path.join(folder, "notes-before-migration-2-20261001T080910Z.sqlite");
      mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-10-01T08:09:10Z") });
      try {
        for (let attempt = 1; attempt <= 4; attempt++) {
          const host = await fixture.startAsync(30_000, declarations);
          Assert.isTrue(host.modules.activeModuleIds.has("tasks"));
          Assert.isFalse(host.modules.activeModuleIds.has("notes"));
          await host.backupChecks;
          host.requestStop("test");
          await host.waitForStopAsync();

          Assert.isFalse(existsSync(older));
          Assert.isTrue(existsSync(path.join(folder, "tasks-before-migration-2-20261001T080910Z.sqlite")));
          const backups = (await readdir(folder)).filter(t => t.startsWith("notes-before-migration-") && t.endsWith(".sqlite"));
          Assert.areEqual(attempt === 1 ? 1 : 2, backups.length, backups.join(","));
          RuntimeHostTests.checkItems(original, 1, "original");
          RuntimeHostTests.checkItems(directory.locateModuleDatabase("notes"), 2, "original");
          mock.timers.tick(1000);
        }

        const live = new DatabaseSync(directory.locateModuleDatabase("notes"));
        try {
          live.exec("DROP TABLE blocked");
        }
        finally {
          live.close();
        }
        const recovered = await fixture.startAsync(30_000, declarations);
        Assert.isTrue(recovered.modules.activeModuleIds.has("notes"));
        await recovered.backupChecks;
        Assert.isFalse(existsSync(original));
        Assert.isFalse(existsSync(`${original}-record`));
        Assert.areEqual(1, (await readdir(folder)).filter(t => t.startsWith("notes-before-migration-") && t.endsWith(".sqlite")).length);
        RuntimeHostTests.checkItems(directory.locateModuleDatabase("notes"), 3, "original,added");
      }
      finally {
        mock.timers.reset();
      }
    });
  }

  @TestMethod
  public migratesAndStartsWithoutWaitingForTheCheckOfAClonedBackupWhichAQuitLeavesToTheNextStart(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      const folder = directory.backupsFolder;
      (await ModuleDatabase.openAsync(directory, "notes", [new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"])])).close();
      const older = path.join(folder, "notes-before-migration-1-20260901T080910Z.sqlite");
      await mkdir(folder, { recursive: true });
      await writeFile(older, "checked");
      await BackupRecord.writeAsync(older, new TextOutputFixture());
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostTests.createRetryingMigrationPart())]);
      using _clone = new FileCloneFixture();

      {
        using check = new HeldBackupCheckFixture();
        const host = await fixture.startAsync(30_000, declarations);
        const held = await check.started;

        Assert.isTrue(host.modules.activeModuleIds.has("notes"));
        Assert.isTrue(existsSync(directory.discoveryFile));
        Assert.isFalse(held.hasExited);
        RuntimeHostTests.checkItems(directory.locateModuleDatabase("notes"), 3, "added");
        Assert.areEqual("older,clone,unchecked", await RuntimeHostTests.describeBackupsAsync(folder, older));

        host.requestStop("test");
        await host.waitForStopAsync();
        Assert.isTrue(held.hasExited);
        Assert.areEqual("older,clone,unchecked", await RuntimeHostTests.describeBackupsAsync(folder, older));
      }

      const next = await fixture.startAsync(30_000, declarations);
      await next.backupChecks;

      Assert.areEqual("clone,record", await RuntimeHostTests.describeBackupsAsync(folder, older));
      Assert.areEqual(0, next.notifications.list.notifications.length);
    });
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public closesTheDataFolderToOtherAccountsAtEachStart(isThere: boolean): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const root = fixture.dataDirectory.root;
      if (isThere) {
        await mkdir(root);
        await chmod(root, 0o755);
      }

      const host = await fixture.startAsync();

      Assert.areEqual(process.platform === "win32" ? 0o666 : 0o700, (await stat(root)).mode & 0o777);
      host.requestStop("test");
      await host.waitForStopAsync();
      Assert.isFalse((await readFile(fixture.dataDirectory.runtimeLog, "utf8")).includes("could not be made private"));
    });
  }

  @TestMethod
  public recordsItselfWhileItHoldsTheDirectoryAndRemovesTheRecordAsItLetsGo(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const records = new OwnershipRecordFile(fixture.dataDirectory.root);
      const host = await fixture.startAsync();
      const record = await records.readAsync();
      host.requestStop("test");
      await host.waitForStopAsync();

      Assert.areEqual(process.pid, record?.process.processId);
      Assert.isNull(await records.readAsync());
    });
  }

  @TestMethod
  public keepsItsRecordAndTheDirectoryUntilTheLastFlushOfItsLogIsOver(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const records = new OwnershipRecordFile(fixture.dataDirectory.root);
      const host = await fixture.startAsync();
      const reached = Promise.withResolvers<void>();
      const flushed = Promise.withResolvers<void>();
      const flushAsync = LogFile.prototype.flushAsync;
      const flushing = mock.method(LogFile.prototype, "flushAsync", async function (this: LogFile) {
        reached.resolve();
        await flushed.promise;
        await flushAsync.call(this);
      });
      try {
        host.requestStop("test");
        await reached.promise;
        const held = [(await records.readAsync())?.process.processId, OwnershipLock.isOwned(fixture.dataDirectory)].join();
        flushed.resolve();
        await host.waitForStopAsync();

        Assert.areEqual([process.pid, true].join(), held);
        Assert.isNull(await records.readAsync());
        Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
      }
      finally {
        flushed.resolve();
        flushing.mock.restore();
      }
    });
  }

  @TestMethod
  public keepsTheDirectoryWhenItsRecordCannotBeEmptiedAtTheStop(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const records = new OwnershipRecordFile(fixture.dataDirectory.root);
      const taking = mock.method(OwnershipLock, "acquire");
      const host = await fixture.startAsync();
      const emptying = mock.method(HeldOwnershipRecord.prototype, "emptyAsync", () => Promise.reject(new Error("EIO: not emptied")));
      try {
        host.requestStop("test");
        const failure = await Assert.throwsAsync(() => host.waitForStopAsync(), Error);

        Assert.areEqual("EIO: not emptied", failure.message);
        Assert.areEqual(process.pid, (await records.readAsync())?.process.processId);
        Assert.isTrue(OwnershipLock.isOwned(fixture.dataDirectory));
      }
      finally {
        taking.mock.restore();
        emptying.mock.restore();
        taking.mock.calls.forEach(t => t.result?.release());
      }
    });
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  @TestData(false)
  @TestData(true)
  public stopsBeforeItTouchesTheRecordOfAnotherRuntimeWhoseDirectoryOrOwnershipFileTookThePlaceOfItsOwn(isFileAlone: boolean): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const { root } = fixture.dataDirectory;
      const next = new DataDirectory(path.join(fixture.root, "next"));
      const aside = new DataDirectory(path.join(fixture.root, "aside"));
      for (const folder of [root, next.root, aside.root])
        await mkdir(folder, { mode: 0o700 });
      using other = OwnershipLock.acquire(next);
      const recorded = isFileAlone ? fixture.dataDirectory : next;
      const record = new OwnershipRecord(new UpdateProcess(4_100, 1_000, 1_010, "runtime"), userInfo().uid, "/opt/app", await FilePlace.readAsync(recorded.root), await FilePlace.readAsync(next.ownershipDatabase), "other");
      await OwnershipRecordFixture.writeAsync(recorded.root, record);
      const acquire = OwnershipLock.acquire.bind(OwnershipLock);
      const taking = mock.method(OwnershipLock, "acquire", (directory: DataDirectory) => {
        const lock = acquire(directory);
        const [from, to, kept] = isFileAlone
          ? [next.ownershipDatabase, directory.ownershipDatabase, aside.ownershipDatabase]
          : [next.root, root, path.join(aside.root, "data")];
        renameSync(to, kept);
        renameSync(from, to);
        return lock;
      });
      let failure: Error;
      try {
        failure = await Assert.throwsAsync(() => fixture.startAsync(), DataDirectoryReplacedException);
      }
      finally {
        taking.mock.restore();
      }

      Assert.isTrue(failure.message.includes(root));
      Assert.areEqual(JSON.stringify(record.toJson()), await new OwnershipRecordFile(root).readTextAsync());
      Assert.isTrue(other.isHeld && OwnershipLock.isOwned(fixture.dataDirectory));
      Assert.isFalse(OwnershipLock.isOwned(isFileAlone ? aside : new DataDirectory(path.join(aside.root, "data"))));
      Assert.isFalse(existsSync(fixture.dataDirectory.shellDatabase));
    });
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public stopsWhenAnotherFolderTookThePlaceOfTheOneItWasMakingPrivate(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const { root } = fixture.dataDirectory;
      const next = path.join(fixture.root, "next");
      const aside = path.join(fixture.root, "aside");
      await mkdir(next, { mode: 0o700 });
      await mkdir(root, { mode: 0o700 });
      await OwnershipRecordFixture.emptyAsync(root);
      await chmod(root, 0o755);
      const opening = new OpeningPatchFixture(new OwnershipRecordFile(root).file, async () => {
        await rename(root, aside);
        await rename(next, root);
      });
      try {
        await Assert.throwsAsync(() => fixture.startAsync(), DataDirectoryReplacedException);
      }
      finally {
        opening[Symbol.dispose]();
      }

      Assert.areEqual(0, (await readdir(root)).length);
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
    });
  }

  @TestMethod
  public stopsWhenAnotherFolderWasThereOnlyWhileItOpenedItsRecord(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      let looks = 0;
      const placing = mock.method(OwnershipPlace.prototype, "isCurrentAsync", () => Promise.resolve(++looks !== 2));
      try {
        await Assert.throwsAsync(() => fixture.startAsync(), DataDirectoryReplacedException);
      }
      finally {
        placing.mock.restore();
      }

      Assert.areEqual(2, looks);
      Assert.areEqual("false,false", [fixture.dataDirectory.shellDatabase, fixture.dataDirectory.discoveryFile].map(t => existsSync(t)).join());
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
    });
  }

  @TestMethod
  public startsAnInstallationWhoseRecordCannotBeOpenedWithoutARecordAndLeavesIt(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const first = await fixture.startAsync();
      first.requestStop("test");
      await first.waitForStopAsync();
      const { root } = fixture.dataDirectory;
      const record = new OwnershipRecord(new UpdateProcess(4_100, 1_000, 1_010, "runtime"), userInfo().uid, "/opt/app", "0:0", "0:0", "earlier");
      await OwnershipRecordFixture.writeAsync(root, record);
      const records = new OwnershipRecordFile(root);
      const opening = new OpeningPatchFixture(records.file, () => Promise.reject(new Error("EBUSY: in use")), false);
      try {
        const host = await fixture.startAsync();
        host.requestStop("test");
        await host.waitForStopAsync();
      }
      finally {
        opening[Symbol.dispose]();
      }

      Assert.areEqual(JSON.stringify(record.toJson()), await records.readTextAsync());
      Assert.isTrue((await readFile(fixture.dataDirectory.runtimeLog, "utf8")).includes("could not record that it holds the data directory: Error: EBUSY: in use"));
    });
  }

  @TestMethod
  public startsWithoutARecordAndKeepsAFileInItsPlace(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const root = fixture.dataDirectory.root;
      await mkdir(root);
      await writeFile(path.join(root, "ownership"), "mine");

      const host = await fixture.startAsync();
      host.requestStop("test");
      await host.waitForStopAsync();

      Assert.areEqual("mine", await readFile(path.join(root, "ownership"), "utf8"));
      Assert.isTrue((await readFile(fixture.dataDirectory.runtimeLog, "utf8")).includes("something else is in the place of its record"));
    });
  }

  @TestMethod
  public startsAndLogsItWhenTheDataFolderCannotBeClosedToOtherAccounts(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const line = "The data folder could not be made private to its user.";
      const open = OpenedDataDirectory.openAsync.bind(OpenedDataDirectory);
      const opening = mock.method(OpenedDataDirectory, "openAsync", (directory: DataDirectory) => open(directory, "linux"));
      const closing = mock.method(PrivateFolder.prototype, "closeAsync", () => Promise.resolve(line));
      try {
        const host = await fixture.startAsync();
        host.requestStop("test");
        await host.waitForStopAsync();
      }
      finally {
        opening.mock.restore();
        closing.mock.restore();
      }

      Assert.areEqual(2, (await readFile(fixture.dataDirectory.runtimeLog, "utf8")).split(line).length);
    });
  }

  @TestMethod
  public keepsTheModuleRunningAndTellsOfAClonedDatabaseFoundDamagedAtEachStartUntilThePersonHasSeenIt(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      const folder = directory.backupsFolder;
      (await ModuleDatabase.openAsync(directory, "notes", [new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"])])).close();
      await CorruptDatabaseFixture.damageAsync(directory.locateModuleDatabase("notes"));
      const older = path.join(folder, "notes-before-migration-1-20260901T080910Z.sqlite");
      await mkdir(folder, { recursive: true });
      await writeFile(older, "checked");
      await BackupRecord.writeAsync(older, new TextOutputFixture());
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostTests.createRetryingMigrationPart())]);
      using _clone = new FileCloneFixture();

      const host = await fixture.startAsync(30_000, declarations);
      await host.backupChecks;

      Assert.isTrue(host.modules.activeModuleIds.has("notes"));
      Assert.areEqual("older,clone,unreported", await RuntimeHostTests.describeBackupsAsync(folder, older));
      const post = host.notifications.list.notifications[0]?.post;
      Assert.areEqual("desktop.databaseDamaged,notes,notes's database is damaged,Error", [post?.kind.text, post?.key, post?.title, post?.severity.toString()].join());
      Assert.areEqual("Some of its data may be missing or wrong. A backup that passed its check is ready.", post?.text);
      Assert.areEqual("Open backups folder", post?.actions.map(t => t.title).join());
      host.requestStop("test");
      await host.waitForStopAsync();
      const log = await readFile(directory.runtimeLog, "utf8");
      Assert.isTrue(log.includes(" is damaged, and so is the database it was cloned from: ") && log.includes(`${path.basename(older)}.`), log);

      const next = await fixture.startAsync(30_000, declarations);
      await next.backupChecks;
      Assert.areEqual(JSON.stringify([post?.toJson()]), JSON.stringify(next.notifications.list.notifications.map(t => t.post.toJson())));
      next.notifications.dismiss(next.notifications.post(RuntimeHostFixture.createAlarm("Other")));
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      connection.sendMessages(new Request("main:1", ShellMethods.markNotificationsRead, null));
      Assert.isFalse((await EventAndResponseFixture.readAsync(connection)).response.hasFailed);
      next.requestStop("test");
      await next.waitForStopAsync();
      Assert.areEqual("older,clone,damaged", await RuntimeHostTests.describeBackupsAsync(folder, older));

      const last = await fixture.startAsync(30_000, declarations);
      await last.backupChecks;
      Assert.areEqual(0, last.notifications.list.notifications.length);
      Assert.areEqual("older,clone,damaged", await RuntimeHostTests.describeBackupsAsync(folder, older));
    });
  }

  @TestMethod
  public tellsOfAPermissionChangeItCouldNotSaveUntilItIsSavedAndTriesOneStillOwedAsItStops(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      using held = new HeldWriterFixture();
      const host = await fixture.startAsync();
      const permissions = host.modules.tools.permissions;
      mock.method(permissions, "requirePermissionsModule", () => undefined);
      permissions.registerAnswerer("notes", new PermissionAnswererFixture(() => Promise.resolve(PermissionDecision.DeniedAlways)), new ModuleLogFixture());
      const denyAsync = (scope: string, subject: string | undefined): Promise<PermissionOutcome> => permissions.requestAsync("notes", RuntimeHostTests.DELETE, new ModuleLogFixture(),
        new ToolSession("session-1", scope, {}, host.modules.tools), { ...RuntimeHostTests.REQUEST, subject }, new AbortController().signal);
      const describe = (): string => host.notifications.list.notifications.map(t => `${t.post.kind.text} ${t.post.severity} ${String(t.isRead)} ${String(t.post.text?.split(". ")[0])}`).join("|");
      held.fail();

      const first = await denyAsync("one", "Plans\u202E");
      await Assert.throwsAsync(() => permissions.savedAsync("notes"), ChangesNotSavedException);
      const owed = describe();
      host.notifications.markAllRead();
      for (const subject of ["b", undefined, "d".repeat(61)]) {
        await denyAsync("one", subject);
        await Assert.throwsAsync(() => permissions.savedAsync("notes"), ChangesNotSavedException);
      }
      const all = describe();
      host.notifications.markAllRead();
      held.fail(3, 1);
      await Assert.throwsAsync(() => permissions.savedAsync("notes"), ChangesNotSavedException);
      const fewer = describe();
      held.recover();
      await permissions.savedAsync("notes");
      const saved = describe();
      held.fail(1);
      await denyAsync("two", "last");
      host.requestStop("test");
      await host.waitForStopAsync();

      Assert.areEqual(PermissionDecision.DeniedAlways, first.decision);
      const notice = "desktop.permissionNotSaved Error";
      const others = "notes: delete item (b); notes: delete item";
      Assert.areEqual(`${notice} false Removed or denied now, but may be allowed again after a restart: notes: delete item (Plans\\u{202E})`, owed);
      Assert.areEqual(`${notice} false Removed or denied now, but may be allowed again after a restart: notes: delete item (Plans\\u{202E}); ${others}; 1 more`, all);
      Assert.areEqual(`${notice} true Removed or denied now, but may be allowed again after a restart: ${others}; notes: delete item (${"d".repeat(60)}\u2026)`, fewer);
      Assert.areEqual(String.empty, saved);
      using database = new DatabaseSync(fixture.dataDirectory.shellDatabase, { readOnly: true });
      Assert.areEqual("one DeniedAlways,one DeniedAlways,one DeniedAlways,one DeniedAlways,two DeniedAlways",
        database.prepare("SELECT scope, decision FROM remembered_permissions ORDER BY scope").all().map(t => `${String(t["scope"])} ${String(t["decision"])}`).join(","));
    });
  }

  @TestMethod
  @TestData("checked", 0)
  @TestData("beside one whose record cannot be read", 0)
  @TestData("missing", 0)
  @TestData("unreadable", 1)
  public postsOneNoticeAndOneLogLineWhenARunningModuleMeetsDamageInItsDatabase(backups: string, failures: number): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      const folder = directory.backupsFolder;
      const file = directory.locateModuleDatabase("notes");
      (await ModuleDatabase.openAsync(directory, "notes", [new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"])])).close();
      await CorruptDatabaseFixture.breakTableAsync(file, "items");
      const backup = path.join(folder, "notes-before-migration-1-20260901T080910Z.sqlite");
      await mkdir(folder, { recursive: true });
      await writeFile(backup, "checked");
      await BackupRecord.writeAsync(backup, new TextOutputFixture());
      await writeFile(`${backup}-days`, RuntimeHostTests.SIX_DAYS);
      const other = path.join(folder, "notes-before-update-20260801T080910Z.sqlite");
      const isOtherUnreadable = backups === "beside one whose record cannot be read";
      if (isOtherUnreadable) {
        await writeFile(other, "kept");
        await mkdir(`${other}-record`);
      }
      const isKept = isOtherUnreadable || backups === "checked";
      const declarations = await fixture.writeModulesAsync([
        new ModuleSourceFixture("notes", RuntimeHostTests.createDamageReadingPart(folder, isKept ? "checked" : backups))
      ]);

      const host = await fixture.startAsync(30_000, declarations);
      host.requestStop("test");
      await host.waitForStopAsync();

      const missing = backups === "missing" ? " There is no older backup that passed its check." : String.empty;
      const checked = isKept ? " A backup that passed its check is ready."
        : backups === "unreadable" ? " The folder with the backups couldn't be read." : missing;
      Assert.areEqual(`desktop.databaseDamaged|notes|notes's database is damaged|Some of its data may be missing or wrong.${checked}`,
        host.notifications.list.notifications.map(t => [t.post.kind.text, t.post.key, t.post.title, t.post.text].join("|")).join("\n"));
      const lines = (await readFile(directory.runtimeLog, "utf8")).split("\n");
      const damaged = lines.filter(t => t.includes(`${path.join("modules", "notes", "notes.sqlite")} is damaged: database disk image is malformed (SQLite code 11).`));
      Assert.areEqual(1, damaged.length, lines.join("\n"));
      Assert.isTrue(damaged[0]?.endsWith(isKept ? `${path.basename(backup)}.` : `(SQLite code 11).${missing}`) ?? false, damaged[0]);
      Assert.areEqual(isOtherUnreadable, lines.some(t =>
        t.includes("could not read the record of the backup ") && t.includes(`${path.basename(other)}, so it keeps that backup`)));
      Assert.areEqual(isOtherUnreadable, existsSync(other));
      Assert.areEqual(failures, lines.filter(t => t.includes("The runtime could not look for a checked backup in ")).length);
      Assert.areEqual(isKept, existsSync(backup));
      Assert.isFalse(existsSync(`${backup}-days`));
    });
  }

  @TestMethod
  public removesTheCopyMadeBeforeAMigrationOnceTheAppStartedWellOnSevenLaterDays(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      (await ModuleDatabase.openAsync(directory, "notes", [new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"])])).close();
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostTests.createRetryingMigrationPart())]);
      const copy = path.join(directory.backupsFolder, "notes-before-migration-2-20261001T080910Z.sqlite");
      const kept: boolean[] = [];
      mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-10-01T08:09:10Z") });
      try {
        for (const hours of [12, 12, 12, 12, 24, 24, 24, 24, 24, 24]) {
          const host = await fixture.startAsync(30_000, declarations);
          await host.backupChecks;
          host.requestStop("test");
          await host.waitForStopAsync();
          kept.push(existsSync(copy));
          mock.timers.tick(hours * 3_600_000);
        }
      }
      finally {
        mock.timers.reset();
      }

      Assert.areEqual([...Array.from({ length: 9 }, () => true), false].join(), kept.join());
      Assert.areEqual(".backup-guard", (await readdir(directory.backupsFolder)).join(","));
      RuntimeHostTests.checkItems(directory.locateModuleDatabase("notes"), 3, "added");
      const log = await readFile(directory.runtimeLog, "utf8");
      Assert.isTrue(log.includes(`${path.basename(copy)} (1 MB), since the app started well with the changed database on 7 days after it was made and the database passed a full check.`), log);
    });
  }

  @TestMethod
  public makesADailyBackupForAModuleThatAsksAndOnlyThenRemovesTheCopyMadeBeforeAMigration(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostTests.createDailyPart())]);
      await mkdir(directory.backupsFolder, { recursive: true });
      const copy = await RuntimeHostTests.writeCountedCopyAsync(directory, "notes");
      const found: string[] = [];

      for (let round = 0; round < 2; round++) {
        const host = await fixture.startAsync(30_000, declarations);
        await host.backupChecks;
        host.requestStop("test");
        await host.waitForStopAsync();
        const daily = (await readdir(directory.backupsFolder)).filter(t => t.startsWith("notes-daily-"));
        found.push(`${String(existsSync(copy))} ${daily.map(t => t.slice(t.indexOf(".sqlite"))).join()}`);
      }

      Assert.areEqual("true .sqlite,.sqlite-record|false .sqlite,.sqlite-record", found.join("|"));
    });
  }

  @TestMethod
  public restoresTheBackupAPersonAskedForBeforeTheModuleOpensItsDatabase(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      const database = directory.locateModuleDatabase("notes");
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostTests.createDailyPart(true))]);
      (await ModuleDatabase.openAsync(directory, "notes", [new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"])])).close();
      await mkdir(directory.backupsFolder, { recursive: true });
      const backup = "notes-daily-20261001T080000Z.sqlite";
      await copyFile(database, path.join(directory.backupsFolder, backup));
      await CorruptDatabaseFixture.breakHeaderAsync(database);
      await new RestoreRequest(backup, "20261002T080000Z").writeAsync(database);

      const reports = mock.method(StartProgress.prototype, "reportWhileAsync");
      let reported: string;
      let state: string;
      let titles: string;
      try {
        const host = await fixture.startAsync(30_000, declarations);
        state = host.modules.report.modules.map(t => `${t.id} ${t.state}`).join();
        host.requestStop("test");
        await host.waitForStopAsync();
        titles = host.notifications.list.notifications.map(t => t.post.title).join();
        reported = reports.mock.calls.map(t => t.arguments[0]).join();
      }
      finally {
        reports.mock.restore();
      }

      Assert.areEqual("restore", reported);
      Assert.areEqual(String.empty, titles);
      Assert.areEqual(`notes ${ModuleState.Active}`, state);
      Assert.isTrue(existsSync(path.join(`${database}-damaged-20261002T080000Z`, "notes.sqlite")));
      Assert.isFalse(existsSync(`${database}-restore`));
    });
  }

  @TestMethod
  @TestData("gone", "The backup couldn't be put in its place. The database is as it was, and the log says why.")
  @TestData("damaged", "The backup is damaged too. The database is as it was.")
  public tellsWhyARestoreFailedAndOpensTheModuleWithTheDatabaseItHad(backup: string, text: string): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostTests.createDailyPart(true))]);
      (await ModuleDatabase.openAsync(directory, "notes", [new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"])])).close();
      const name = "notes-daily-20261001T080000Z.sqlite";
      if (backup === "damaged") {
        await mkdir(directory.backupsFolder, { recursive: true });
        const file = path.join(directory.backupsFolder, name);
        await copyFile(directory.locateModuleDatabase("notes"), file);
        await CorruptDatabaseFixture.damageAsync(file);
        await BackupRecord.writeAsync(file, new TextOutputFixture());
      }
      await new RestoreRequest(name, "20261002T080000Z").writeAsync(directory.locateModuleDatabase("notes"));

      const host = await fixture.startAsync(30_000, declarations);
      const state = host.modules.report.modules.map(t => t.state).join();
      const post = host.notifications.list.notifications[0]?.post;
      host.requestStop("test");
      await host.waitForStopAsync();

      Assert.areEqual(ModuleState.Active, state);
      Assert.areEqual("desktop.databaseNotRestored|notes|notes's backup wasn't restored|Error",
        [post?.kind.text, post?.key, post?.title, post?.severity].join("|"));
      Assert.areEqual(text, String(post?.text));
      Assert.isFalse((await readdir(path.dirname(directory.locateModuleDatabase("notes")))).some(t => t.includes("-damaged-") || t.includes("-restor")));
    });
  }

  @TestMethod
  @TestData(true, "Restoring notes's backup moved a file|Warning", "")
  @TestData(false, "notes's backup wasn't restored|Error", "The backup couldn't be put in its place. The database is as it was, and the log says why. ")
  public tellsWhereItMovedAFileThatWasNotPartOfTheRestore(hasBackup: boolean, title: string, failure: string): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      const database = directory.locateModuleDatabase("notes");
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostTests.createDailyPart(true))]);
      (await ModuleDatabase.openAsync(directory, "notes", [new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"])])).close();
      const backup = "notes-daily-20261001T080000Z.sqlite";
      await mkdir(directory.backupsFolder, { recursive: true });
      if (hasBackup)
        await copyFile(database, path.join(directory.backupsFolder, backup));
      await writeFile(`${database}-restoring-20261002T080000Z`, "theirs");
      await new RestoreRequest(backup, "20261002T080000Z").writeAsync(database);

      const host = await fixture.startAsync(30_000, declarations);
      const posts = host.notifications.list.notifications.map(t => t.post);
      host.requestStop("test");
      await host.waitForStopAsync();

      const found = `${database}-found-20261002T080000Z`;
      Assert.areEqual(title, posts.map(t => `${t.title}|${t.severity}`).join());
      Assert.areEqual(`${failure}Another file was in the database's place. It is now in ${found}.`, String(posts[0]?.text));
      Assert.areEqual("theirs", await readFile(path.join(found, "notes.sqlite"), "utf8"));
      Assert.isFalse(existsSync(`${database}-restore`));
    });
  }

  @TestMethod
  public keepsAModuleClosedWhileItsRestoreIsNotFinished(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const database = fixture.dataDirectory.locateModuleDatabase("notes");
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostTests.createDailyPart(true))]);
      await mkdir(path.dirname(database), { recursive: true });
      await writeFile(`${database}-restore`, "unreadable");

      const host = await fixture.startAsync(30_000, declarations);
      const state = host.modules.report.modules.map(t => `${t.state} ${String(t.cause)}`).join();
      host.requestStop("test");
      await host.waitForStopAsync();

      Assert.areEqual(`${ModuleState.Failed} Restoring its backup didn't finish.`, state);
      Assert.isFalse(existsSync(database));
    });
  }

  @TestMethod
  @TestData("the restore is waiting")
  @TestData("the restore is done but not settled")
  public keepsAModuleClosedThatNoLongerSettlesARestore(when: string): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      const database = directory.locateModuleDatabase("notes");
      const backup = "notes-daily-20261001T080000Z.sqlite";
      const migrations = [new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"])];
      (await ModuleDatabase.openAsync(directory, "notes", migrations)).close();
      await mkdir(directory.backupsFolder, { recursive: true });
      await copyFile(database, path.join(directory.backupsFolder, backup));
      await new RestoreRequest(backup, "20261002T080000Z").writeAsync(database);
      if (when !== "the restore is waiting") {
        const source = new RestoreSource("notes", directory.backupsFolder, path.dirname(database), migrations, () => Promise.resolve(null));
        const restore = new DatabaseRestore(database, source, new AbortController().signal, new PassThrough());
        await restore.runAsync();
        await restore.finishAsync();
      }
      const isWaiting = existsSync(`${database}-restore`);

      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostTests.createDailyPart())]);
      const host = await fixture.startAsync(30_000, declarations);
      const state = host.modules.report.modules.map(t => `${t.state} ${String(t.cause)} ${String(t.restorableFrom)}`).join();
      host.requestStop("test");
      await host.waitForStopAsync();

      Assert.areEqual(when === "the restore is waiting", isWaiting);
      Assert.areEqual(`${ModuleState.Failed} This version of the module can't finish restoring its backup. null`, state);
      Assert.areEqual(isWaiting, existsSync(`${database}-restore`));
    });
  }

  @TestMethod
  public removesNoBackupWhileAModuleIsSwitched(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostTests.createDailyPart())]);
      await mkdir(directory.backupsFolder, { recursive: true });
      const copy = await RuntimeHostTests.writeCountedCopyAsync(directory, "notes");
      await writeFile(path.join(directory.backupsFolder, "notes-daily-1-unprotected-20261001T080000Z.sqlite"), "older");
      const seen: string[] = [];
      let isTurn = false;
      const { runBetweenSwitchesAsync } = ModuleHost.prototype;
      const removeDailyAsync = BackupRetention.removeDailyAsync.bind(BackupRetention);
      const removeLeftoversAsync = DatabaseBackup.removeLeftoversAsync.bind(DatabaseBackup);
      const removeUnneededAsync = BackupRetention.removeUnneededAsync.bind(BackupRetention);
      const mocks = [
        mock.method(ModuleHost.prototype, "runBetweenSwitchesAsync", function(this: ModuleHost, action: () => Promise<void>): Promise<void> {
          return runBetweenSwitchesAsync.call(this, async () => {
            isTurn = true;
            await action();
            isTurn = false;
          });
        }),
        mock.method(DatabaseBackup, "removeLeftoversAsync", (folder: string, diagnostics: Writable) => {
          if (isTurn)
            seen.push("unfinished true");
          return removeLeftoversAsync(folder, diagnostics);
        }),
        mock.method(BackupRetention, "removeDailyAsync", (file: string, hasCheckedSuccessor: boolean, diagnostics: Writable) => {
          seen.push(`older ${String(isTurn)}`);
          return removeDailyAsync(file, hasCheckedSuccessor, diagnostics);
        }),
        mock.method(BackupRetention, "removeUnneededAsync", (file: string, days: number, diagnostics: Writable) => {
          seen.push(`unneeded ${String(isTurn)}`);
          return removeUnneededAsync(file, days, diagnostics);
        })
      ];
      try {
        for (let round = 0; round < 2; round++) {
          const host = await fixture.startAsync(30_000, declarations);
          await host.backupChecks;
          host.requestStop("test");
          await host.waitForStopAsync();
        }
      }
      finally {
        for (const entry of mocks)
          entry.mock.restore();
      }

      Assert.areEqual("unfinished true,older true,unneeded true", seen.join());
      Assert.isFalse(existsSync(copy));
    });
  }

  @TestMethod
  public readsTheOlderDailyBackupsOnceItHasStartedAndNothingRuns(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostTests.createDailyPart())]);
      const first = await fixture.startAsync(30_000, declarations);
      await first.backupChecks;
      first.requestStop("test");
      await first.waitForStopAsync();
      const older = path.join(directory.backupsFolder, "notes-daily-0-unprotected-20261001T080000Z.sqlite");
      await copyFile(directory.locateModuleDatabase("notes"), older);
      const removed = Promise.withResolvers<string>();
      const removing = mock.method(BackupRetention, "removeDailyAsync", (file: string) => {
        removed.resolve(file);
        return Promise.resolve();
      });
      const { start } = DailyBackups.prototype;
      const starting = mock.method(DailyBackups.prototype, "start", function(this: DailyBackups, checks: BackupChecks): void {
        start.call(this, checks);
        this.judge();
      });
      try {
        const host = await fixture.startAsync(30_000, declarations);

        Assert.areEqual(older, await removed.promise);
        host.requestStop("test");
        await host.waitForStopAsync();
      }
      finally {
        starting.mock.restore();
        removing.mock.restore();
      }
    });
  }

  @TestMethod
  public keepsTheCopyMadeBeforeAMigrationWhenItsCheckEndsWhileTheAppQuits(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostTests.createDailyPart())]);
      await mkdir(directory.backupsFolder, { recursive: true });
      const copy = await RuntimeHostTests.writeCountedCopyAsync(directory, "notes");
      const ended = Promise.withResolvers<void>();
      const found: (string | null)[] = [];
      const checked = Promise.withResolvers<void>();
      const { checkDatabase } = BackupChecks.prototype;
      const { end } = DailyBackups.prototype;
      const checking = mock.method(BackupChecks.prototype, "checkDatabase",
        function(this: BackupChecks, file: string, finishAsync: (problem: string | null) => Promise<void>): void {
          checkDatabase.call(this, file, async problem => {
            found.push(problem);
            checked.resolve();
            await ended.promise;
            await finishAsync(problem);
          });
        });
      const ending = mock.method(DailyBackups.prototype, "end", function(this: DailyBackups): void {
        end.call(this);
        ended.resolve();
      });
      try {
        const host = await fixture.startAsync(30_000, declarations);
        await checked.promise;
        host.requestStop("test");
        await host.waitForStopAsync();
      }
      finally {
        checking.mock.restore();
        ending.mock.restore();
      }

      Assert.areEqual(JSON.stringify([null]), JSON.stringify(found));
      Assert.isTrue(existsSync(copy));
    });
  }

  @TestMethod
  public tellsOfDamageThatADailyBackupFinds(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostTests.createDailyPart())]);
      (await ModuleDatabase.openAsync(directory, "notes", [new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"])])).close();
      await CorruptDatabaseFixture.damageAsync(directory.locateModuleDatabase("notes"));

      const host = await fixture.startAsync(30_000, declarations);
      await host.backupChecks;
      host.requestStop("test");
      await host.waitForStopAsync();

      Assert.areEqual("notes's database is damaged", host.notifications.list.notifications.map(t => t.post.title).join());
      Assert.isFalse((await readdir(directory.backupsFolder)).some(t => t.startsWith("notes-daily-")));
    });
  }

  @TestMethod
  @TestData("notes", "notes")
  @TestData("desktop", ProductInfo.current.name)
  public keepsTheCopyAfterSevenGoodDaysWhileTheDatabaseIsDamagedThoughNobodyMeetsIt(owner: string, name: string): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostTests.createDamageReadingPart(directory.backupsFolder, "checked"))]);
      const first = await fixture.startAsync(30_000, declarations);
      first.requestStop("test");
      await first.waitForStopAsync();
      await CorruptDatabaseFixture.damageAsync(owner === "notes" ? directory.locateModuleDatabase(owner) : directory.shellDatabase);
      await mkdir(directory.backupsFolder, { recursive: true });
      const copy = await RuntimeHostTests.writeCountedCopyAsync(directory, owner);
      const found: string[] = [];

      for (let round = 0; round < 2; round++) {
        await writeFile(`${copy}-days`, RuntimeHostTests.SIX_DAYS);
        const host = await fixture.startAsync(30_000, declarations);
        await host.backupChecks;
        found.push(`${String(existsSync(copy))} ${String(existsSync(`${copy}-days`))} ${host.notifications.list.notifications.map(t => t.post.title).join()}`);
        host.requestStop("test");
        await host.waitForStopAsync();
      }

      Assert.areEqual(2, found.filter(t => t === `true false ${name}'s database is damaged`).length, found.join("\n"));
    });
  }

  @TestMethod
  public countsTheDaysAnewForAModuleThatFailedAndKeepsThoseOfAModuleTheBuildNoLongerHas(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      await mkdir(directory.backupsFolder, { recursive: true });
      const [failed, gone] = [await RuntimeHostTests.writeCountedCopyAsync(directory, "notes"), await RuntimeHostTests.writeCountedCopyAsync(directory, "gone")];
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostTests.createFailingMigrationPart())]);

      const host = await fixture.startAsync(30_000, declarations);

      Assert.isFalse(host.modules.activeModuleIds.has("notes"));
      Assert.isTrue(existsSync(failed) && existsSync(gone));
      Assert.isFalse(existsSync(`${failed}-days`));
      Assert.areEqual(RuntimeHostTests.SIX_DAYS, await readFile(`${gone}-days`, "utf8"));
    });
  }

  @TestMethod
  public countsTheDaysAnewAfterAStartThatCouldNotOpenItsOwnDatabase(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      await mkdir(directory.backupsFolder, { recursive: true });
      const copy = await RuntimeHostTests.writeCountedCopyAsync(directory, "desktop");
      await writeFile(directory.shellDatabase, "This is plain text, not a SQLite database, and it is long enough to have a header.");

      await Assert.throwsAsync(() => fixture.startAsync(), Error);

      Assert.isTrue(existsSync(copy));
      Assert.isFalse(existsSync(`${copy}-days`));
    });
  }

  @TestMethod
  public keepsTheDaysOfAModuleThatIsOffAndCountsAnewOnceItFailsToTurnOn(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      await mkdir(directory.backupsFolder, { recursive: true });
      const copy = await RuntimeHostTests.writeCountedCopyAsync(directory, "notes");
      const file = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostTests.createFailingMigrationPart())], [], ["notes"]);
      const host = await fixture.startAsync(30_000, file);
      const kept = await readFile(`${copy}-days`, "utf8");
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      await RuntimeHostFixture.callAsync(connection, "main:1", ShellMethods.setSetting, new SettingValue(new SettingKey(QualifiedName.parse("notes.enabled")), true).toJson());
      await host.modules.switching;
      host.requestStop("test");
      await host.waitForStopAsync();

      Assert.areEqual(RuntimeHostTests.SIX_DAYS, kept);
      Assert.isTrue(existsSync(copy));
      Assert.isFalse(existsSync(`${copy}-days`));
    });
  }

  @TestMethod
  public namesTheAppForItsOwnDamagedDatabaseAndTheIdOfAModuleTheBuildNoLongerHas(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const folder = fixture.dataDirectory.backupsFolder;
      await mkdir(folder, { recursive: true });
      for (const owner of ["desktop", "gone"]) {
        const file = path.join(folder, `${owner}-before-migration-2-20261001T080910Z.sqlite`);
        await CorruptDatabaseFixture.writeAsync(file);
        await writeFile(`${file}-unchecked`, String.empty);
      }

      const host = await fixture.startAsync();
      await host.backupChecks;

      Assert.areEqual(["gone's database is damaged", `${ProductInfo.current.name}'s database is damaged`].join(),
        host.notifications.list.notifications.map(t => t.post.title).sort((a, b) => a.startsWith("gone") ? -1 : b.startsWith("gone") ? 1 : 0).join());
      Assert.isTrue(host.notifications.list.notifications.every(t => String(t.post.text).endsWith("There is no older backup that passed its check.")));
    });
  }

  @TestMethod
  public startsANewDataDirectoryWithTheSettingsOfAnotherAndNeverCopiesThemAgain(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await using person = await TemporaryFolderFixture.createAsync();
      const source = new DataDirectory(person.path);
      await RuntimeHostTests.writeThemeAsync(source, "\"dark\"");
      const first = await fixture.startAsync(undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, source);
      first.requestStop("test");
      await first.waitForStopAsync();
      await RuntimeHostTests.writeThemeAsync(source, "\"light\"");

      const second = await fixture.startAsync(undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, source);
      second.requestStop("test");
      await second.waitForStopAsync();

      Assert.areEqual("\"dark\"", await RuntimeHostTests.readThemeAsync(fixture.dataDirectory));
    });
  }

  @TestMethod
  public answersAnotherBuildWithTheFrozenExchange(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const work = host.work.begin("Indexing the project");
      const identity = JSON.stringify(RuntimeBuild.identity.toJson());

      const { connection, response: answer } = await fixture.handshakeAsync("other", RuntimeHostTests.OTHER);
      connection.send(
        "{\"kind\":\"Request\",\"id\":\"other:1\",\"method\":\"desktop.stop\",\"payload\":{\"policy\":\"IfIdle\"}}\n"
        + "{\"kind\":\"Request\",\"id\":\"other:2\",\"method\":\"desktop.moveAside\",\"payload\":null}\n");
      const refused = await connection.readTextAsync();
      const conflict = await connection.readTextAsync();
      connection.send("{\"kind\":\"Request\",\"id\":\"other:3\",\"method\":\"desktop.stop\",\"payload\":{\"policy\":\"StopWork\"}}\n");
      const stopped = await connection.readTextAsync();

      Assert.areEqual(
        "{\"kind\":\"Response\",\"id\":\"other:0\",\"failure\":{\"code\":\"BuildMismatch\",\"message\":\"Another build of Noldova Desktop Sample owns this data directory.\","
        + `"details":{"identity":${identity},"executablePath":${JSON.stringify(process.execPath)}}}}`,
        answer.toText());
      Assert.areEqual(
        "{\"kind\":\"Response\",\"id\":\"other:1\",\"failure\":{\"code\":\"Conflict\",\"message\":\"Work is in progress; stopping now would interrupt it.\","
        + "\"details\":{\"descriptions\":[\"Indexing the project\"]}}}",
        conflict);
      Assert.areEqual(
        "{\"kind\":\"Response\",\"id\":\"other:2\",\"failure\":{\"code\":\"BuildMismatch\",\"message\":\"A connection from another build may only ask the runtime to stop.\"}}",
        refused);
      Assert.areEqual("{\"kind\":\"Response\",\"id\":\"other:3\",\"payload\":null}", stopped);
      Assert.isTrue(work.signal.aborted);
      Assert.areEqual("request", await host.waitForStopAsync());
    });
  }

  @PlatformFixture.windowsOnly()
  @TestMethod
  public blocksItsOwnTcpPortForWebViews(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await fixture.startAsync();
      const discovery = await fixture.readDiscoveryAsync();
      const { connection: mainProcess } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      const answer = await RuntimeHostFixture.callAsync(mainProcess, "main:1", ShellMethods.readWebViewBlockedPorts, null);

      Assert.areEqual(String(Endpoint.parse(discovery.endpoint).port), WebViewBlockedPorts.fromJson(answer.payload).ports.join(","));
    });
  }

  @PlatformFixture.posixOnly()
  @TestMethod
  public blocksNoPortForItsSocket(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await fixture.startAsync();
      const { connection: mainProcess } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      const answer = await RuntimeHostFixture.callAsync(mainProcess, "main:1", ShellMethods.readWebViewBlockedPorts, null);

      Assert.areEqual("[]", JSON.stringify(WebViewBlockedPorts.fromJson(answer.payload).ports));
    });
  }

  @TestMethod
  public answersTheMainProcessAfterAskingForAModulesWebViews(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("pages", RuntimeHostFixture.PART)], ["pages"]));
      const { connection: mainProcess } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      const answer = await RuntimeHostFixture.callAsync(mainProcess, "main:1", ShellMethods.readWebViewBlockedPorts, null);
      const asked = await mainProcess.readEventAsync();

      Assert.areEqual("main:1", answer.id);
      Assert.areEqual("desktop.webViewCommand {\"call\":1,\"module\":\"pages\",\"action\":\"List\"}", `${asked.name.toString()} ${JSON.stringify(asked.payload)}`);
    });
  }

  @TestMethod
  public async readsTheAnswerToItsOwnRequestPastWhatComesFirst(): Promise<void> {
    const event = new Event(QualifiedName.parse("notes.changed"), null);
    await using server = await RawServerFixture.startAsync(frame => [event.toText(), Response.success("main:0", "another").toText(), Response.success(RawServerFixture.readId(frame), "own").toText()]);
    using connection = await RawConnectionFixture.connectAsync(server.endpoint);

    const answer = await RuntimeHostFixture.callAsync(connection, "main:1", ShellMethods.readWebViewBlockedPorts, null);
    const left = await EventAndResponseFixture.readAsync(connection);

    Assert.areEqual("own", answer.payload);
    Assert.areEqual("notes.changed another", `${left.event.name.toString()} ${String(left.response.payload)}`);
  }

  @PlatformFixture.posixOnly()
  @TestMethod
  public namesTheAppImageItRunsFromAsItsProgram(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const environment = { ...process.env, APPIMAGE: "/home/person/Noldova Desktop Sample.AppImage", APPDIR: path.dirname(process.execPath) };
      const host = await fixture.startAsync(30_000, undefined, undefined, environment);
      const discovery = await fixture.readDiscoveryAsync();

      const { connection, response: answer } = await fixture.handshakeAsync("other", RuntimeHostTests.OTHER);
      connection.send("{\"kind\":\"Request\",\"id\":\"other:1\",\"method\":\"desktop.stop\",\"payload\":{\"policy\":\"IfIdle\"}}\n");

      Assert.areEqual("/home/person/Noldova Desktop Sample.AppImage", discovery.executablePath);
      Assert.isTrue(answer.toText().includes("\"executablePath\":\"/home/person/Noldova Desktop Sample.AppImage\""), answer.toText());
      Assert.areEqual("request", await host.waitForStopAsync());
    });
  }

  @TestMethod
  public stopsAsUnreachedWhenNoClientConnectsWithinItsLaunchTimeoutThoughItsIdleGraceIsShorter(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync(20, undefined, undefined, process.env, new ServerSettings(), null, RuntimeHostTests.PRESENCE, null, 200);

      Assert.areEqual("unreached", await host.waitForStopAsync());
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
    });
  }

  @TestMethod
  public stopsWithoutWaitingWhenTheProcessThatStartedItHasEndedBeforeAnyClientConnected(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const exited = spawnSync(process.execPath, ["-e", String.empty]).pid;

      const host = await RuntimeHostTests.startForLauncherAsync(fixture, String(exited), RuntimeHostTests.PRESENCE);

      Assert.areEqual("launcher", await host.waitForStopAsync());
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
      Assert.isTrue((await readFile(fixture.dataDirectory.runtimeLog, "utf8")).includes("The process that started the runtime ended before any client reached it, so the runtime stops."));
    });
  }

  @TestMethod
  public staysForAClientThatConnectsWhileItLooksForTheEndedProcessThatStartedIt(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const exited = spawnSync(process.execPath, ["-e", String.empty]).pid;
      const listed = Promise.withResolvers<string>();
      const table = new ProcessTableFixture([() => listed.promise]);
      const host = await RuntimeHostTests.startForLauncherAsync(fixture, String(exited), new ProcessPresence("linux", table, new WindowsProcessApiFixture()));
      await WaitFixture.reachAsync("the look for the process", () => table.reads === 1);

      const { connection, response } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      listed.resolve(String.empty);
      const answer = await RuntimeHostFixture.callAsync(connection, "main:1", ShellMethods.work, null);

      Assert.areEqual("false|false", `${response.hasFailed}|${answer.hasFailed}`);
      Assert.isTrue(await WaitFixture.isPendingAsync(host.waitForStopAsync()));
      host.requestStop("test");
      Assert.areEqual("test", await host.waitForStopAsync());
    });
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public finishesItsWorkPastItsLaunchTimeoutWhenItsLauncherIsGoneBeforeAnyClientConnected(hasClient: boolean): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const launchTimeout = 500;
      const exited = spawnSync(process.execPath, ["-e", String.empty]).pid;
      const listed = Promise.withResolvers<string>();
      const table = new ProcessTableFixture([() => listed.promise]);
      const host = await RuntimeHostTests.startForLauncherAsync(fixture, String(exited), new ProcessPresence("linux", table, new WindowsProcessApiFixture()), launchTimeout);
      const work = host.work.begin("Indexing the project");
      listed.resolve(String.empty);
      const pastTimeout = new IdleParticipantFixture();
      const passed = pastTimeout.waitForIdleAsync();
      using timeout = new IdleMonitor(launchTimeout, pastTimeout);
      timeout.check();
      await passed;
      const whileWorking = await WaitFixture.isPendingAsync(host.waitForStopAsync());

      const client = hasClient ? await fixture.handshakeAsync("main", RuntimeBuild.identity) : null;
      work[Symbol.dispose]();
      client?.connection[Symbol.dispose]();
      await WaitFixture.reachAsync("the work's end", () => host.isIdle);

      Assert.isTrue(whileWorking);
      if (hasClient) {
        Assert.isTrue(await WaitFixture.isPendingAsync(host.waitForStopAsync()));
        host.requestStop("test");
      }
      Assert.areEqual(hasClient ? "test" : "launcher", await host.waitForStopAsync());
    });
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public finishesItsWorkPastItsLaunchTimeoutWhileItStillLooksForItsLauncher(hasClient: boolean): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const launchTimeout = 500;
      const exited = spawnSync(process.execPath, ["-e", String.empty]).pid;
      const listed = Promise.withResolvers<string>();
      const table = new ProcessTableFixture([() => listed.promise]);
      const host = await RuntimeHostTests.startForLauncherAsync(fixture, String(exited), new ProcessPresence("linux", table, new WindowsProcessApiFixture()), launchTimeout);
      const work = host.work.begin("Indexing the project");
      const pastTimeout = new IdleParticipantFixture();
      const passed = pastTimeout.waitForIdleAsync();
      using timeout = new IdleMonitor(launchTimeout, pastTimeout);
      timeout.check();
      await passed;
      const whileWorking = `${work.signal.aborted}|${await WaitFixture.isPendingAsync(host.waitForStopAsync())}`;

      const client = hasClient ? await fixture.handshakeAsync("main", RuntimeBuild.identity) : null;
      work[Symbol.dispose]();
      using later = host.work.begin("Reading the project");

      Assert.areEqual("false|true", whileWorking);
      if (hasClient) {
        Assert.isFalse(client?.response.hasFailed ?? true);
        Assert.isTrue(await WaitFixture.isPendingAsync(host.waitForStopAsync()));
        host.requestStop("test");
      }
      Assert.areEqual(hasClient ? "test" : "unreached", await host.waitForStopAsync());
      Assert.isTrue(later.signal.aborted);
      listed.resolve(String.empty);
    });
  }

  @TestMethod
  public stopsWithoutItsIdleGraceWhenTheProcessThatStartedItEndsWhileItIsConnecting(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const listed = Promise.withResolvers<string>();
      const table = new ProcessTableFixture([() => listed.promise, String.empty], () => 0);
      const host = await RuntimeHostTests.startForLauncherAsync(fixture, String(process.pid), new ProcessPresence("linux", table, new WindowsProcessApiFixture()));
      await WaitFixture.reachAsync("the look for the process", () => table.reads === 1);
      const { connection, response } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      Assert.isFalse(response.hasFailed);

      connection[Symbol.dispose]();
      await WaitFixture.reachAsync("the client's end", () => host.isIdle);
      listed.resolve(`${process.pid} 1 ${process.pid} 10:00`);

      Assert.areEqual("launcher", await host.waitForStopAsync());
      Assert.isTrue((await readFile(fixture.dataDirectory.runtimeLog, "utf8")).includes("The process that started the runtime ended while it was still connecting, so the runtime stops."));
    });
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public stopsOnceTheLastClientLeavesWhenItsLauncherWasGoneBeforeButWaitsItsIdleGraceAfterANewClient(hasNewClient: boolean): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const exited = spawnSync(process.execPath, ["-e", String.empty]).pid;
      const listed = Promise.withResolvers<string>();
      const table = new ProcessTableFixture([() => listed.promise]);
      const host = await RuntimeHostTests.startForLauncherAsync(fixture, String(exited), new ProcessPresence("linux", table, new WindowsProcessApiFixture()));
      await WaitFixture.reachAsync("the look for the process", () => table.reads === 1);
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      listed.resolve(String.empty);
      await WaitFixture.reachAsync("the launcher's end in the log", async () => (await readFile(fixture.dataDirectory.runtimeLog, "utf8")).includes(
        "The process that started the runtime ended, so the runtime stops once nothing uses it."));
      const whileConnected = await WaitFixture.isPendingAsync(host.waitForStopAsync());

      if (hasNewClient)
        (await fixture.handshakeAsync("cli", RuntimeBuild.identity)).connection[Symbol.dispose]();
      connection[Symbol.dispose]();
      await WaitFixture.reachAsync("the clients' end", () => host.isIdle);

      Assert.isTrue(whileConnected);
      if (hasNewClient) {
        Assert.isTrue(await WaitFixture.isPendingAsync(host.waitForStopAsync()));
        host.requestStop("test");
      }
      Assert.areEqual(hasNewClient ? "test" : "launcher", await host.waitForStopAsync());
    });
  }

  @TestMethod
  public takesNoClientFromTheMomentItStopsWithNoneConnected(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await RuntimeHostTests.startForLauncherAsync(fixture, String(process.pid), RuntimeHostTests.PRESENCE);
      const endpoint = Endpoint.parse((await fixture.readDiscoveryAsync()).endpoint);

      host.requestStop("test");
      const refusal = await Assert.throwsAsync(() => RawConnectionFixture.connectAsync(endpoint), Error);

      Assert.isTrue(["ENOENT", "ECONNREFUSED"].includes(String(ErrorCodeFixture.of(refusal))));
      Assert.areEqual("test", await host.waitForStopAsync());
    });
  }

  @TestMethod
  public stopsAfterItsIdleGraceOnceItsFirstClientHasLeft(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync(50, undefined, undefined, process.env, new ServerSettings(), null, RuntimeHostTests.PRESENCE, null, RuntimeHostTests.LAUNCH_PAST_TEST_LIMIT);
      const { connection, response } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      Assert.isFalse(response.hasFailed);

      connection[Symbol.dispose]();

      Assert.areEqual("idle", await host.waitForStopAsync());
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
    });
  }

  @TestMethod
  public takesAFirstClientThatConnectsPastItsIdleGrace(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync(20, undefined, undefined, process.env, new ServerSettings(), null, RuntimeHostTests.PRESENCE, null, RuntimeHostTests.LAUNCH_PAST_TEST_LIMIT);
      const pastGrace = new IdleParticipantFixture();
      using grace = new IdleMonitor(20, pastGrace);
      const graceEnded = pastGrace.waitForIdleAsync();
      grace.check();
      await graceEnded;

      const { connection, response } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      Assert.isFalse(response.hasFailed);
      Assert.isFalse(host.isIdle);
      connection[Symbol.dispose]();
      Assert.areEqual("idle", await host.waitForStopAsync());
    });
  }

  @TestMethod
  public stopsWhileItHoldsDataFromBeforeTheShellAndLetsGoOfItsFiles(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const root = fixture.dataDirectory.root;
      await mkdir(root, { recursive: true });
      await writeFile(path.join(root, "noldova-desktop.db"), "old data");
      const host = await fixture.startAsync();
      const programs = host.programs.length;
      await host.backupChecks;

      const { connection: refused, response: answer } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      refused.sendMessages(new Request("main:1", ShellMethods.stop, new StopRequest(StopPolicy.StopWork).toJson()));
      const stopped = await refused.readResponseAsync();
      const reason = await host.waitForStopAsync();

      Assert.areEqual(0, programs);
      Assert.areEqual(FailureCode.PreShellData, answer.failure?.code);
      Assert.isFalse(stopped.hasFailed);
      Assert.areEqual("request", reason);
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
      Assert.isFalse(existsSync(fixture.dataDirectory.discoveryFile));
      Assert.isFalse(existsSync(path.join(root, "desktop.sqlite")));
      Assert.areEqual("old data", await readFile(path.join(root, "noldova-desktop.db"), "utf8"));
      await rm(root, { recursive: true });
      Assert.isFalse(existsSync(root));
    });
  }

  @TestMethod
  public refusesAtOnceADirectoryARuntimeOwnsAndServes(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      using lock = OwnershipLock.acquire(fixture.dataDirectory);
      await mkdir(fixture.dataDirectory.discoveryFolder, { recursive: true });
      await writeFile(fixture.dataDirectory.discoveryFile, "{}");

      await Assert.throwsAsync(() => fixture.startAsync(30_000, undefined, RuntimeHostTests.TAKEOVER_PAST_TEST_LIMIT), DataDirectoryOwnedException);

      Assert.isTrue(lock.isHeld);
    });
  }

  @TestMethod
  public aLaunchDiscardedByItsClientCannotTakeOverAfterTheWinnerQuits(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const winner = await fixture.startAsync();
      const startLog = path.join(fixture.dataDirectory.logsFolder, RuntimeHostTests.START_LOG);
      await writeFile(startLog, String.empty);
      await rm(startLog);
      winner.requestStop("test");
      await winner.waitForStopAsync();

      await Assert.throwsAsync(() => fixture.startAsync(30_000, undefined, undefined, process.env, new ServerSettings(), null, RuntimeHostTests.PRESENCE, RuntimeHostTests.START_LOG),
        DataDirectoryOwnedException);

      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
      Assert.isFalse(existsSync(fixture.dataDirectory.discoveryFile));
    });
  }

  @TestMethod
  public aWaitingLaunchTakesOverWhenTheFirstRuntimeOpensItsLogButExitsBeforeDiscovery(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const folder = fixture.dataDirectory.logsFolder;
      const first = "start-aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee.log";
      await mkdir(folder, { recursive: true });
      await writeFile(path.join(folder, first), String.empty);
      await writeFile(path.join(folder, RuntimeHostTests.START_LOG + ".waiting"), String(process.pid));
      await writeFile(path.join(folder, RuntimeHostTests.START_LOG), String.empty);
      {
        using lock = OwnershipLock.acquire(fixture.dataDirectory);
        const log = await RuntimeLog.openAsync(lock, first);
        await log.closeAsync();
      }

      Assert.isFalse(existsSync(fixture.dataDirectory.discoveryFile));
      await fixture.startAsync(30_000, undefined, undefined, process.env, new ServerSettings(), null, RuntimeHostTests.PRESENCE, RuntimeHostTests.START_LOG);

      Assert.isTrue(OwnershipLock.isOwned(fixture.dataDirectory));
      Assert.isTrue(existsSync(fixture.dataDirectory.discoveryFile));
    });
  }

  @TestMethod
  public takesOverADirectoryOnceARuntimeStoppingWithoutDiscoveryLetsGo(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await mkdir(fixture.dataDirectory.logsFolder, { recursive: true });
      await writeFile(path.join(fixture.dataDirectory.logsFolder, RuntimeHostTests.START_LOG), String.empty);
      const lock = OwnershipLock.acquire(fixture.dataDirectory);
      const release = setTimeout(() => lock.release(), 200);

      try {
        await fixture.startAsync(30_000, undefined, 20_000, process.env, new ServerSettings(), null, RuntimeHostTests.PRESENCE, RuntimeHostTests.START_LOG);
      }
      finally {
        clearTimeout(release);
        lock.release();
      }

      Assert.isTrue(OwnershipLock.isOwned(fixture.dataDirectory));
      Assert.isTrue(existsSync(fixture.dataDirectory.discoveryFile));
    });
  }

  @TestMethod
  public leavesADirectoryToAStartingRuntimeOnceItPublishesDiscovery(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      using lock = OwnershipLock.acquire(fixture.dataDirectory);
      await mkdir(fixture.dataDirectory.discoveryFolder, { recursive: true });
      const publish = setTimeout(() => {
        writeFileSync(`${fixture.dataDirectory.discoveryFile}.part`, "{}");
        RenameRetryFixture.renameSync(`${fixture.dataDirectory.discoveryFile}.part`, fixture.dataDirectory.discoveryFile);
      }, 200);

      try {
        await Assert.throwsAsync(() => fixture.startAsync(30_000, undefined, RuntimeHostTests.TAKEOVER_PAST_TEST_LIMIT), DataDirectoryOwnedException);
      }
      finally {
        clearTimeout(publish);
      }

      Assert.isTrue(lock.isHeld);
    });
  }

  @Category("Timing")
  @TestMethod
  public refusesADirectoryWhoseOwnerWithoutDiscoveryHoldsItPastTheTakeoverTime(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      using lock = OwnershipLock.acquire(fixture.dataDirectory);
      const started = Date.now();

      await Assert.throwsAsync(() => fixture.startAsync(30_000, undefined, 400), DataDirectoryOwnedException);

      Assert.isTrue(Date.now() - started >= 400, "A timing test: the start keeps trying for its 400 ms takeover time before it refuses; a busy machine only makes the wait longer, so it cannot fail this bound.");
      Assert.isTrue(lock.isHeld);
    });
  }

  @TestMethod
  public releasesOwnershipWhenTheDatabaseCannotOpen(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await mkdir(path.join(fixture.dataDirectory.root, "desktop.sqlite"), { recursive: true });

      await Assert.throwsAsync(() => fixture.startAsync(), Error);

      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
    });
  }

  @TestMethod
  public closesItsDatabaseAndReleasesOwnershipWhenTheSettingsItStartsFromCannotBeStored(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await using person = await TemporaryFolderFixture.createAsync("desktop-runtime-");
      const source = new DataDirectory(person.path);
      const database = new DatabaseSync(source.shellDatabase);
      try {
        database.exec("CREATE TABLE setting_scopes (scope_name, scope_id, parent_name, parent_id)");
        database.exec("CREATE TABLE setting_values (name, scope_name, scope_id, device, value)");
        database.exec("INSERT INTO setting_values VALUES ('terminal.fontSize', '', '', '', NULL)");
      }
      finally {
        database.close();
      }

      const failure = await Assert.throwsAsync(() => fixture.startAsync(undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, undefined, source), Error);

      Assert.areEqual("NOT NULL constraint failed: setting_values.value", failure.message);
      Assert.areEqual("true,false", [fixture.dataDirectory.shellDatabase, `${fixture.dataDirectory.shellDatabase}-wal`].map(t => existsSync(t)).join(","));
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
    });
  }

  @TestMethod
  public releasesOwnershipWhenItCannotPublish(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const otherPlatform = process.platform === "win32" ? "linux" : "win32";
      const checking = mock.method(KeyFolder, "requirePrivateAsync", () => Promise.resolve());
      try {
        await Assert.throwsAsync(() => RuntimeHost.startAsync(new RuntimeOptions(fixture.dataDirectory), otherPlatform, {}, ProcessPresence.create(otherPlatform)), Error);
      }
      finally {
        checking.mock.restore();
      }

      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
      Assert.isFalse(existsSync(fixture.dataDirectory.discoveryFile));
    });
  }

  @TestMethod
  public releasesOwnershipWhenItsStartFailsBeforeItHasADiscovery(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await mkdir(fixture.dataDirectory.discoveryFile, { recursive: true });

      await Assert.throwsAsync(() => fixture.startAsync(), Error);

      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
      Assert.isTrue(existsSync(fixture.dataDirectory.discoveryFile), "the start leaves what it couldn't remove");
    });
  }

  @TestMethod
  public leavesNoDiscoveryWhenAClientStopsItBeforeItsStartEnds(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const published = Promise.withResolvers<void>();
      const released = Promise.withResolvers<void>();
      const { endAsync } = StartProgress.prototype;
      const { release } = OwnershipLock.prototype;
      let isStarting = true;
      const daily = mock.method(DailyBackups.prototype, "start");
      const ending = mock.method(StartProgress.prototype, "endAsync", async function(this: StartProgress): Promise<void> {
        const isStart = isStarting;
        isStarting = false;
        await endAsync.call(this);
        if (isStart) {
          published.resolve();
          await released.promise;
        }
      });
      const releasing = mock.method(OwnershipLock.prototype, "release", function(this: OwnershipLock): void {
        release.call(this);
        released.resolve();
      });
      try {
        const starting = fixture.startAsync();
        await published.promise;
        await RuntimeHostTests.requestStopAsync(fixture);
        const host = await starting;

        Assert.areEqual("request", await host.waitForStopAsync());
      }
      finally {
        daily.mock.restore();
        ending.mock.restore();
        releasing.mock.restore();
      }

      Assert.isFalse(existsSync(fixture.dataDirectory.discoveryFile));
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
      Assert.areEqual(1, releasing.mock.callCount(), "the runtime stops once");
      Assert.areEqual(0, daily.mock.callCount(), "a stopped runtime starts no daily backups");
    });
  }

  @TestMethod
  public startsNoBackupWorkWhenAClientStopsItWhileItsStartTrimsTheBackups(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const trimming = Promise.withResolvers<void>();
      const released = Promise.withResolvers<void>();
      const { release } = OwnershipLock.prototype;
      const trim = mock.method(BackupRetention, "trimAsync", async (): Promise<void> => {
        trimming.resolve();
        await released.promise;
      });
      const count = mock.method(BackupDays.prototype, "countAsync");
      const daily = mock.method(DailyBackups.prototype, "start");
      const releasing = mock.method(OwnershipLock.prototype, "release", function(this: OwnershipLock): void {
        release.call(this);
        released.resolve();
      });
      try {
        const starting = fixture.startAsync();
        await trimming.promise;
        await RuntimeHostTests.requestStopAsync(fixture);
        const host = await starting;

        Assert.areEqual("request", await host.waitForStopAsync());
      }
      finally {
        trim.mock.restore();
        count.mock.restore();
        daily.mock.restore();
        releasing.mock.restore();
      }

      Assert.areEqual(0, count.mock.callCount(), "a stopped runtime counts no day");
      Assert.areEqual(0, daily.mock.callCount(), "a stopped runtime starts no daily backups");
    });
  }

  @TestMethod
  public keepsDailyBackupsEndedWhenAClientStopsItWhileItsStartCountsTheDay(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const counting = Promise.withResolvers<void>();
      const ended = Promise.withResolvers<void>();
      const { end } = DailyBackups.prototype;
      const count = mock.method(BackupDays.prototype, "countAsync", async (): Promise<readonly UncheckedBackup[]> => {
        counting.resolve();
        await ended.promise;
        return [];
      });
      const daily = mock.method(DailyBackups.prototype, "start");
      const ending = mock.method(DailyBackups.prototype, "end", function(this: DailyBackups): void {
        end.call(this);
        ended.resolve();
      });
      try {
        const starting = fixture.startAsync();
        await counting.promise;
        await RuntimeHostTests.requestStopAsync(fixture);
        const host = await starting;

        Assert.areEqual("request", await host.waitForStopAsync());
      }
      finally {
        count.mock.restore();
        daily.mock.restore();
        ending.mock.restore();
      }

      Assert.areEqual(0, daily.mock.callCount(), "a stopped runtime starts no daily backups");
    });
  }

  @TestMethod
  public reportsAStopThatFails(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      await rm(fixture.dataDirectory.discoveryFile);
      await mkdir(fixture.dataDirectory.discoveryFile);

      host.requestStop("first");
      host.requestStop("second");

      await Assert.throwsAsync(() => host.waitForStopAsync(), Error);
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
      Assert.isTrue((await readFile(fixture.dataDirectory.runtimeLog, "utf8")).includes("EISDIR"), "the stop's failure is in the runtime's log");
    });
  }

  @TestMethod
  public deactivatesItsModulesAndClosesItsDatabaseWhenItsSocketCannotBeRemovedAndReportsEachFailure(): Promise<void> {
    if (process.platform === "win32")
      return Promise.resolve();
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostFixture.PART)]));
      const socket = path.join(fixture.dataDirectory.discoveryFolder, "runtime.sock");
      const databaseLog = `${fixture.dataDirectory.shellDatabase}-wal`;
      Assert.isTrue(existsSync(socket) && existsSync(databaseLog), "the socket and the open database's log exist");
      for (const file of [socket, fixture.dataDirectory.discoveryFile]) {
        await rm(file);
        await mkdir(file);
      }

      host.requestStop("test");
      const failure = await Assert.throwsAsync(() => host.waitForStopAsync(), AggregateError);

      Assert.areEqual("2 steps of the runtime's stop failed.", failure.message);
      Assert.isTrue(existsSync(path.join(fixture.dataDirectory.root, "modules", "notes", "deactivated")), "the module stopped");
      Assert.isFalse(existsSync(databaseLog), "the database closed");
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
      const log = await readFile(fixture.dataDirectory.runtimeLog, "utf8");
      Assert.isTrue(log.includes(socket) && log.includes("DiscoveryPublisher.withdrawAsync"), log);
    });
  }

  @TestMethod
  public waitsForEveryModulesStopBeforeItReleasesOwnershipWhenOneFailsWithAnErrorItCannotDescribe(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const failing = "export class RuntimePart { async activateAsync() {} async deactivateAsync() { "
        + "throw { [Symbol.for(\"nodejs.util.inspect.custom\")]() { throw new Error(\"unread\"); } }; } }";
      const slow = "export class RuntimePart { async activateAsync() {} async deactivateAsync() { "
        + "const allowed = new Promise(resolve => process.once(\"notes-may-stop\", resolve)); process.emit(\"notes-stopping\"); await allowed; } }";
      const host = await fixture.startAsync(30_000, await fixture.writeModulesAsync([
        new ModuleSourceFixture("notes", slow), new ModuleSourceFixture("tasks", failing)
      ]));
      const signals: EventEmitter = process;
      const stopping = once(signals, "notes-stopping");

      host.requestStop("test");
      const stopped = Assert.throwsAsync(() => host.waitForStopAsync(), AggregateError);
      await Promise.race([stopping, stopped]);
      const isOwnedMeanwhile = OwnershipLock.isOwned(fixture.dataDirectory);
      signals.emit("notes-may-stop");
      const failure = await stopped;

      Assert.areEqual("One or more runtime parts failed to deactivate.", failure.message);
      Assert.isTrue(isOwnedMeanwhile, "the data folder is owned while the other module stops");
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
      Assert.isTrue((await readFile(fixture.dataDirectory.runtimeLog, "utf8")).includes("an error the runtime cannot describe"));
    });
  }

  @TestMethod
  public writesItsDiagnosticsToItsLog(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();

      await new Promise<void>(resolve => host.log.diagnostics.write("The module notes failed.\n", () => resolve()));
      host.requestStop("test");
      await host.waitForStopAsync();

      Assert.isTrue(/^\S+Z The module notes failed\.\n$/.test(await readFile(fixture.dataDirectory.runtimeLog, "utf8")));
    });
  }

  @TestMethod
  public startsAndLogsALeftoverAppImageCopyItCannotEnd(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const record = path.join(fixture.dataDirectory.logsFolder, "copy-11111111-2222-4333-8444-555555555555.log");
      await mkdir(record, { recursive: true });

      const host = await fixture.startAsync();
      host.requestStop("test");
      await host.waitForStopAsync();

      const log = await readFile(fixture.dataDirectory.runtimeLog, "utf8");
      Assert.isTrue(/The runtime could not end the AppImage copy recorded in .+, so the record is left: Error: EISDIR/.test(log), log);
      Assert.isTrue(existsSync(record), "the record is left");
    });
  }

  @TestMethod
  public removesItsOwnAppImageExtractionAndRecordWhenItStops(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await using extraction = await TemporaryFolderFixture.createAsync("desktop-runtime-");
      await mkdir(fixture.dataDirectory.logsFolder, { recursive: true });
      await writeFile(path.join(fixture.dataDirectory.logsFolder, RuntimeHostTests.START_LOG), String.empty);
      const host = await fixture.startAsync(30_000, undefined, undefined, process.env, new ServerSettings(), null, RuntimeHostTests.PRESENCE, RuntimeHostTests.START_LOG);
      await new AppImageCopyRecord(new UpdateProcess(process.pid, 0, 1, "runtime"), extraction.path).writeAsync(RuntimeHostTests.locateCopyRecord(fixture));

      host.requestStop("test");
      await host.waitForStopAsync();

      Assert.areEqual("false,false", [extraction.path, RuntimeHostTests.locateCopyRecord(fixture)].map(t => existsSync(t)).join(","));
    });
  }

  @TestMethod
  public removesItsOwnAppImageExtractionAndRecordWhenItCannotStart(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await using extraction = await TemporaryFolderFixture.createAsync("desktop-runtime-");
      const [holder] = await RuntimeHostTests.PRESENCE.stampAsync([[process.pid, "runtime launcher"]]);
      if (Object.isUndefined(holder))
        throw new Error("The process table does not list the test's process.");
      await mkdir(path.join(fixture.dataDirectory.root, "desktop.sqlite"), { recursive: true });
      await mkdir(fixture.dataDirectory.logsFolder, { recursive: true });
      await writeFile(path.join(fixture.dataDirectory.logsFolder, RuntimeHostTests.START_LOG), String.empty);
      await new AppImageCopyRecord(holder, extraction.path).writeAsync(RuntimeHostTests.locateCopyRecord(fixture));

      await Assert.throwsAsync(() => fixture.startAsync(30_000, undefined, undefined, process.env, new ServerSettings(), null, RuntimeHostTests.PRESENCE, RuntimeHostTests.START_LOG), Error);

      Assert.areEqual("false,false", [extraction.path, RuntimeHostTests.locateCopyRecord(fixture)].map(t => existsSync(t)).join(","));
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
    });
  }

  @TestMethod
  public releasesOwnershipWhenItsLogCannotOpen(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await mkdir(fixture.dataDirectory.root, { recursive: true });
      await writeFile(fixture.dataDirectory.logsFolder, "not a folder");

      await Assert.throwsAsync(() => fixture.startAsync(), Error);

      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
    });
  }

  @TestMethod
  public removesTheDiscoveryAnEarlierOwnerLeftBeforeItActivatesItsModulesAndListens(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await mkdir(fixture.dataDirectory.discoveryFolder, { recursive: true });
      await writeFile(fixture.dataDirectory.discoveryFile, "{\"token\":\"earlier-token\"}");
      const probed = process.platform === "win32"
        ? [fixture.dataDirectory.discoveryFile]
        : [fixture.dataDirectory.discoveryFile, path.join(fixture.dataDirectory.discoveryFolder, "runtime.sock")];

      const host = await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostTests.createDiscoveryProbePart(probed))]));
      const discovery = await fixture.readDiscoveryAsync();
      host.requestStop("test");
      await host.waitForStopAsync();

      Assert.areEqual(probed.map(() => "absent").join(","), await readFile(path.join(fixture.dataDirectory.locateModuleFolder("notes"), "probe"), "utf8"));
      Assert.areNotEqual("earlier-token", discovery.token);
      if (process.platform !== "win32")
        Assert.areEqual(probed[1], discovery.endpoint);
    });
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public refusesAKeyFolderThatIsNoFolderOfItsOwnBeforeItOpensAnything(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const elsewhere = path.join(fixture.dataDirectory.root, "..", "elsewhere");
      await mkdir(elsewhere);
      await writeFile(path.join(elsewhere, "runtime.json"), "{\"token\":\"earlier-token\"}");
      await mkdir(fixture.dataDirectory.root, { recursive: true });
      await symlink(elsewhere, fixture.dataDirectory.discoveryFolder);

      await Assert.throwsAsync(() => fixture.startAsync(), KeyFolderNotPrivateException);

      Assert.areEqual("{\"token\":\"earlier-token\"}", await readFile(path.join(elsewhere, "runtime.json"), "utf8"));
      Assert.isFalse(existsSync(fixture.dataDirectory.shellDatabase));
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
    });
  }

  @TestMethod
  public removesTheProgressAnEarlierStartLeftBeforeItActivatesItsModules(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const first = await fixture.startAsync();
      first.requestStop("test");
      await first.waitForStopAsync();
      const file = fixture.dataDirectory.startProgressFile;
      await writeFile(file, `${process.pid} 1 900000`);

      const second = await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostTests.createDiscoveryProbePart([file]))]));
      second.requestStop("test");
      await second.waitForStopAsync();

      Assert.areEqual("absent", await readFile(path.join(fixture.dataDirectory.locateModuleFolder("notes"), "probe"), "utf8"));
    });
  }

  @TestMethod
  public listsTheProgramsItsModulesRunAndEndsThemWhenItStops(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("clock", RuntimeHostTests.createProgramPart())]));

      const programs = host.programs.map(t => `${t.moduleId} ${t.program}`);
      const processId = host.programs[0]?.processId ?? 0;
      host.requestStop("test");
      await host.waitForStopAsync();

      Assert.areEqual(`clock ${process.execPath}`, programs.join(","));
      Assert.isTrue(processId > 0);
      Assert.isFalse(ProgramFixture.isRunning(processId));
      Assert.areEqual(0, host.programs.length);
    });
  }

  @TestMethod
  public followsDoNotDisturbAndMutedModulesFromTheSettingsAcrossARestart(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("clock", RuntimeHostFixture.createNotificationPart())]);
      const first = await fixture.startAsync(30_000, declarations);
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const doNotDisturb = (device: string): SettingKey => new SettingKey(QualifiedName.parse("desktop.doNotDisturb"), null, device);

      connection.sendMessages(new Request("main:1", ShellMethods.setSetting, new SettingValue(doNotDisturb("laptop"), true).toJson()));
      const quietChange = await connection.readEventAsync();
      const quiet = await EventAndResponseFixture.readAsync(connection);
      connection.sendMessages(new Request("main:2", ShellMethods.setSetting, new SettingValue(new SettingKey(QualifiedName.parse("desktop.mutedModules")), ["clock"]).toJson()));
      await connection.readEventAsync();
      const muted = await EventAndResponseFixture.readAsync(connection);
      connection.sendMessages(new Request("main:3", ShellMethods.setSetting, new SettingValue(new SettingKey(QualifiedName.parse("desktop.panelSize"), null, "laptop"), 14).toJson()));
      const unrelated = await EventAndResponseFixture.readAsync(connection);
      first.requestStop("test");
      await first.waitForStopAsync();
      const second = await fixture.startAsync(30_000, declarations);
      const { connection: again } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const laptop = await RuntimeHostFixture.callAsync(again, "main:4", ShellMethods.notifications, new NotificationsQuery("laptop").toJson());
      const desk = await RuntimeHostFixture.callAsync(again, "main:5", ShellMethods.notifications, new NotificationsQuery("desk").toJson());
      again.sendMessages(new Request("main:6", ShellMethods.resetSetting, doNotDisturb("laptop").toJson()));
      await again.readEventAsync();
      const loud = await EventAndResponseFixture.readAsync(again);
      second.requestStop("test");
      await second.waitForStopAsync();

      const broadcast = (event: Event): NotificationBroadcast => NotificationBroadcast.fromJson(event.payload);
      Assert.areEqual("desktop.settingsChanged|laptop||null", `${quietChange.name.text}|${broadcast(quiet.event).quietDevices.join(",")}|${broadcast(quiet.event).mutedModules.join(",")}|${JSON.stringify(quiet.response.payload)}`);
      Assert.areEqual("laptop|clock", `${broadcast(muted.event).quietDevices.join(",")}|${broadcast(muted.event).mutedModules.join(",")}`);
      Assert.areEqual("desktop.settingsChanged|null", `${unrelated.event.name.text}|${JSON.stringify(unrelated.response.payload)}`);
      Assert.areEqual("true|clock,false|clock", [laptop, desk].map(t => NotificationState.fromJson(t.payload)).map(t => `${String(t.isDoNotDisturb)}|${t.mutedModules.join(",")}`).join(","));
      Assert.areEqual("|clock", `${broadcast(loud.event).quietDevices.join(",")}|${broadcast(loud.event).mutedModules.join(",")}`);
    });
  }

  @TestMethod
  public movesTheBindingForACommandsFormerNameBeforeModulesActivate(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const part = [
        "import { mkdir, writeFile } from \"node:fs/promises\";",
        "import path from \"node:path\";",
        String.empty,
        "export class RuntimePart {",
        "  async activateAsync(context) {",
        "    let read;",
        "    try {",
        "      read = JSON.stringify(context.settings.read(\"desktop.keyBindings\"));",
        "    } catch (error) {",
        "      read = String(error);",
        "    }",
        "    await mkdir(context.moduleFolder, { recursive: true });",
        "    await writeFile(path.join(context.moduleFolder, \"bindings\"), read);",
        "  }",
        String.empty,
        "  async deactivateAsync() {",
        "  }",
        "}",
        String.empty
      ].join("\n");
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", part)]);
      const activated = path.join(fixture.dataDirectory.locateModuleFolder("notes"), "bindings");
      const first = await fixture.startAsync(30_000, declarations);
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      connection.sendMessages(new Request("main:1", ShellMethods.setSetting, new SettingValue(new SettingKey(QualifiedName.parse("desktop.keyBindings")), { "notes.old": "Mod+K" }).toJson()));
      const stored = await EventAndResponseFixture.readAsync(connection);
      first.requestStop("test");
      await first.waitForStopAsync();
      const before = await readFile(activated, "utf8");
      const text = await readFile(declarations, "utf8");
      const renamed = text.replace("\"description\":\"notes\",", "\"description\":\"notes\",\"formerNames\":{\"notes.tick\":[\"notes.old\"]},");
      await writeFile(declarations, renamed);
      const second = await fixture.startAsync(30_000, declarations);
      second.requestStop("test");
      await second.waitForStopAsync();
      const after = await readFile(activated, "utf8");

      Assert.areNotEqual(text, renamed);
      Assert.areEqual("desktop.settingsChanged|null", `${stored.event.name.text}|${JSON.stringify(stored.response.payload)}`);
      Assert.areEqual(JSON.stringify({}), before);
      Assert.areEqual(JSON.stringify({ "notes.tick": "Mod+K" }), after);
    });
  }

  @TestMethod
  public servesAClientThatNeverAsksForModules(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostFixture.PART)]));

      const { connection, response: answer } = await fixture.handshakeAsync("older", RuntimeBuild.identity);
      connection.send(
        "{\"kind\":\"Request\",\"id\":\"older:1\",\"method\":\"notes.echo\",\"payload\":1}\n"
        + "{\"kind\":\"Request\",\"id\":\"older:2\",\"method\":\"desktop.stop\",\"payload\":{\"policy\":\"IfIdle\"}}\n");
      const echoed = await connection.readTextAsync();
      const stopped = await connection.readTextAsync();

      Assert.isFalse(answer.hasFailed);
      Assert.areEqual("{\"kind\":\"Response\",\"id\":\"older:1\",\"payload\":1}", echoed);
      Assert.areEqual("{\"kind\":\"Response\",\"id\":\"older:2\",\"payload\":null}", stopped);
      Assert.areEqual("request", await host.waitForStopAsync());
    });
  }

  @TestMethod
  public activatesItsModulesOnceDataFromBeforeTheShellIsMovedAside(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostFixture.PART)]);
      await mkdir(fixture.dataDirectory.root, { recursive: true });
      await writeFile(path.join(fixture.dataDirectory.root, "noldova-desktop.db"), "old data");
      const host = await fixture.startAsync(30_000, declarations);
      const before = host.modules.report.modules.length;

      const { connection: refused } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      refused.sendMessages(new Request("main:1", ShellMethods.moveAside, null));
      await refused.readResponseAsync();
      await refused.waitForCloseAsync();
      const { connection: admitted } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      admitted.sendMessages(new Request("main:2", new QualifiedName("notes", "echo"), "after"));
      const echoed = await admitted.readResponseAsync();

      Assert.areEqual(0, before);
      Assert.areEqual("\"after\"", JSON.stringify(echoed.payload));
    });
  }

  @TestMethod
  public tellsAWindowAsNewThatNoTerminalOpenedBeforeItWasThere(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const file = fixture.dataDirectory.terminalHostFile;
      await mkdir(path.dirname(file), { recursive: true, mode: 0o700 });
      await writeFile(file, "mine");
      const part = new ModuleSourceFixture("clock", RuntimeHostTests.createLastingTerminalPart(fixture.dataDirectory.root));
      const host = await fixture.startAsync(30_000, await fixture.writeModulesAsync([part], [], [], [], ["clock"]));
      await WaitFixture.untilAsync(() => host.notifications.list.notifications.length > 0, 30_000, 1);
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const readAsync = async (id: string, window?: number): Promise<NotificationState> => {
        connection.sendMessages(new Request(id, ShellMethods.notifications, new NotificationsQuery("laptop").toJson(), undefined, window));
        return NotificationState.fromJson((await connection.readAnswerAsync(id)).payload);
      };
      await readAsync("main:1");
      const tray = host.notifications.list.notifications.length;
      const first = await readAsync("main:2", 1);
      await WaitFixture.untilAsync(() => host.notifications.list.notifications.length > 1, 30_000, 1);
      const [told, ...others] = host.notifications.list.notifications;

      Assert.areEqual("clock.alarm: refused: TerminalHostNameTakenException", first.notifications.map(t => `${t.post.kind.text}: ${t.post.title} ${t.post.text ?? String.empty}`.trimEnd()).join("|"));
      Assert.areEqual("1 1 1", [tray, first.notifications.length, others.length].join(" "));
      Assert.areEqual("desktop.terminalsUnavailable: Terminals can't be opened", `${String(told?.post.kind.text)}: ${String(told?.post.title)}`);
      Assert.isTrue((told?.sequence ?? 0) > first.sequence);
      Assert.areEqual("mine", await readFile(file, "utf8"));
    });
  }

  @TestMethod
  public refusesToStartWithUnreadableDeclarations(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const declarations = path.join(fixture.root, "declarations.json");
      await writeFile(declarations, "{");

      await Assert.throwsAsync(() => fixture.startAsync(30_000, declarations), DeclarationsUnreadableException);

      Assert.isFalse(existsSync(fixture.dataDirectory.root));
    });
  }

  private static createProgramPart(): string {
    const api = pathToFileURL(path.join(path.dirname(RuntimeEntry.entryPath), "..", "api", "index.js")).href;
    return [
      `import { ProcessRequest } from ${JSON.stringify(api)};`,
      String.empty,
      "export class RuntimePart {",
      "  async activateAsync(context) {",
      `    await context.startProcessAsync(new ProcessRequest(${JSON.stringify(process.execPath)}, [${JSON.stringify(ProgramFixture.file)}, "wait"], ${JSON.stringify(path.dirname(ProgramFixture.file))}));`,
      "  }",
      String.empty,
      "  async deactivateAsync() {",
      "  }",
      "}",
      String.empty
    ].join("\n");
  }

  private static checkItems(file: string, position: number, items: string): void {
    const database = new DatabaseSync(file, { readOnly: true });
    try {
      Assert.areEqual(position, database.prepare("SELECT * FROM migration_history").all().length);
      Assert.areEqual(items, database.prepare("SELECT name FROM items ORDER BY rowid").all().map(t => t["name"]).join(","));
    }
    finally {
      database.close();
    }
  }

  private static async describeBackupsAsync(folder: string, older: string): Promise<string> {
    const names = (await readdir(folder)).filter(t => t.startsWith("notes-before-migration-") && !t.startsWith(path.basename(older))).sort();
    return [...existsSync(older) ? ["older"] : [], ...names.map(t => t.endsWith(".sqlite") ? "clone" : t.slice(t.lastIndexOf("-") + 1))].join();
  }

  private static async requestStopAsync(fixture: RuntimeHostFixture): Promise<void> {
    const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
    connection.sendMessages(new Request("main:1", ShellMethods.stop, new StopRequest(StopPolicy.IfIdle).toJson()));
  }

  private static async writeCountedCopyAsync(directory: DataDirectory, owner: string): Promise<string> {
    const copy = path.join(directory.backupsFolder, `${owner}-before-migration-2-20260901T080910Z.sqlite`);
    await writeFile(copy, "checked");
    await BackupRecord.writeAsync(copy, new TextOutputFixture());
    await writeFile(`${copy}-days`, RuntimeHostTests.SIX_DAYS);
    return copy;
  }

  private static createDailyPart(settlesRestore: boolean = false): string {
    const api = pathToFileURL(path.join(path.dirname(RuntimeEntry.entryPath), "..", "api", "index.js")).href;
    return [
      `import { Migration } from ${JSON.stringify(api)};`,
      "export class RuntimePart {",
      "  migrations = [new Migration(\"create-items\", [\"CREATE TABLE items (name TEXT) STRICT\"])];",
      `  settlesRestore = ${String(settlesRestore)};`,
      "  async activateAsync(context) {",
      "    context.dailyBackup.turn(true);",
      "  }",
      "  async deactivateAsync() {}",
      "}",
      String.empty
    ].join("\n");
  }

  private static createRetryingMigrationPart(): string {
    const api = pathToFileURL(path.join(path.dirname(RuntimeEntry.entryPath), "..", "api", "index.js")).href;
    return [
      `import { Migration } from ${JSON.stringify(api)};`,
      "export class RuntimePart {",
      "  migrations = [",
      "    new Migration(\"create-items\", [\"CREATE TABLE items (name TEXT) STRICT\"]),",
      "    new Migration(\"create-tags\", [\"CREATE TABLE tags (id INTEGER) STRICT\"]),",
      "    new Migration(\"add-item\", [\"INSERT INTO items VALUES ('added')\", \"CREATE TABLE blocked (id INTEGER) STRICT\"])",
      "  ];",
      "  async activateAsync() {}",
      "  async deactivateAsync() {}",
      "}",
      String.empty
    ].join("\n");
  }

  private static createDamageReadingPart(folder: string, backups: string): string {
    const api = pathToFileURL(path.join(path.dirname(RuntimeEntry.entryPath), "..", "api", "index.js")).href;
    return [
      `import { Migration } from ${JSON.stringify(api)};`,
      "import { rmSync, writeFileSync } from \"node:fs\";",
      "export class RuntimePart {",
      "  migrations = [new Migration(\"create-items\", [\"CREATE TABLE items (name TEXT) STRICT\"])];",
      "  async activateAsync(context) {",
      backups === "checked" ? String.empty : `    rmSync(${JSON.stringify(folder)}, { recursive: true });`,
      backups === "unreadable" ? `    writeFileSync(${JSON.stringify(folder)}, "");` : String.empty,
      "    for (let index = 0; index < 2; index++)",
      "      try { context.database.readAll(\"SELECT name FROM items\"); } catch {}",
      "  }",
      "  async deactivateAsync() {}",
      "}",
      String.empty
    ].join("\n");
  }

  private static createFailingMigrationPart(): string {
    const api = pathToFileURL(path.join(path.dirname(RuntimeEntry.entryPath), "..", "api", "index.js")).href;
    return [
      `import { Migration } from ${JSON.stringify(api)};`,
      String.empty,
      "export class RuntimePart {",
      "  migrations = [",
      "    new Migration(\"create-items\", [\"CREATE TABLE items (name TEXT) STRICT\"]),",
      "    new Migration(\"create-items-again\", [\"CREATE TABLE items (name TEXT) STRICT\"])",
      "  ];",
      String.empty,
      "  async activateAsync() {",
      "  }",
      String.empty,
      "  async deactivateAsync() {",
      "  }",
      "}",
      String.empty
    ].join("\n");
  }

  private static createLastingTerminalPart(folder: string): string {
    return [
      `import { NotificationPost, QualifiedName } from ${JSON.stringify(import.meta.resolve("@noldova/desktop.protocol"))};`,
      `import { LastingPseudoTerminalOptions, PseudoTerminalRequest } from ${JSON.stringify(import.meta.resolve("@noldova/desktop.runtime"))};`,
      String.empty,
      "export class RuntimePart {",
      "  async activateAsync(context) {",
      "    const lasting = new LastingPseudoTerminalOptions(\"shell\", import.meta.url);",
      `    const request = new PseudoTerminalRequest({ spawn: () => undefined }, process.execPath, [], ${JSON.stringify(folder)}, 80, 24, {}, { lasting });`,
      "    const outcome = await context.startPseudoTerminalAsync(request).then(() => \"opened\", t => `refused: ${t.cause?.name ?? t.name}`);",
      "    context.postNotification(new NotificationPost(QualifiedName.parse(\"clock.alarm\"), null, outcome, null, \"Success\", null, [], null));",
      "  }",
      String.empty,
      "  async deactivateAsync() {",
      "  }",
      "}",
      String.empty
    ].join("\n");
  }

  private static createDiscoveryProbePart(files: readonly string[]): string {
    return [
      "import { existsSync } from \"node:fs\";",
      "import { mkdir, writeFile } from \"node:fs/promises\";",
      "import path from \"node:path\";",
      String.empty,
      "export class RuntimePart {",
      "  async activateAsync(context) {",
      "    await mkdir(context.moduleFolder, { recursive: true });",
      `    await writeFile(path.join(context.moduleFolder, "probe"), ${JSON.stringify(files)}.map(t => existsSync(t) ? "present" : "absent").join(","));`,
      "  }",
      String.empty,
      "  async deactivateAsync() {",
      "  }",
      "}",
      String.empty
    ].join("\n");
  }

  private static async writeThemeAsync(directory: DataDirectory, value: string): Promise<void> {
    const lock = OwnershipLock.acquire(directory);
    try {
      using database = await ShellDatabase.openAsync(lock, ShellMigrations.all);
      database.run("INSERT INTO setting_values (name, scope_name, scope_id, device, value) VALUES ('desktop.theme', '', '', '', ?) "
        + "ON CONFLICT (name, scope_name, scope_id, device) DO UPDATE SET value = excluded.value", value);
    }
    finally {
      lock.release();
    }
  }

  private static async readThemeAsync(directory: DataDirectory): Promise<string> {
    const lock = OwnershipLock.acquire(directory);
    try {
      using database = await ShellDatabase.openAsync(lock, ShellMigrations.all);
      return String(database.read("SELECT value FROM setting_values WHERE name = 'desktop.theme' AND scope_name = ''")?.["value"]);
    }
    finally {
      lock.release();
    }
  }

  private static locateCopyRecord(fixture: RuntimeHostFixture): string {
    return path.join(fixture.dataDirectory.logsFolder, `copy-${RuntimeHostTests.START_LOG.slice("start-".length)}`);
  }

  private static async startForLauncherAsync(fixture: RuntimeHostFixture, launcher: string, presence: ProcessPresence,
    launchTimeout: number = RuntimeHostTests.LAUNCH_PAST_TEST_LIMIT): Promise<RuntimeHost> {
    const startLog = path.join(fixture.dataDirectory.logsFolder, RuntimeHostTests.START_LOG);
    await mkdir(fixture.dataDirectory.logsFolder, { recursive: true });
    await writeFile(startLog, String.empty);
    await writeFile(`${startLog}.waiting`, launcher);
    return await fixture.startAsync(30_000, undefined, undefined, process.env, new ServerSettings(), null, presence, RuntimeHostTests.START_LOG, launchTimeout);
  }
}
