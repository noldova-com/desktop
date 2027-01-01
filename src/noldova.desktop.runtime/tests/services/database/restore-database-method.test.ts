/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import path from "node:path";
import { mock } from "node:test";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { FailureCode, ModuleState, Request, RestoreDatabaseRequest, ShellMethods } from "@noldova/desktop.protocol";
import { type DataDirectory, Migration, ModuleDatabase, RequestContext, RuntimeBuild, RuntimeEntry, type RuntimeHost } from "@noldova/desktop.runtime";

import { MethodFailureException } from "../../../src/exceptions/method-failure.exception.js";
import type { WorkItem } from "../../../src/models/work-item.js";
import { BackupRecord } from "../../../src/services/database/backup-record.js";
import { RestoreDatabaseMethod } from "../../../src/services/database/restore-database-method.js";
import { FileFlush } from "../../../src/services/files/file-flush.js";
import { WorkTracker } from "../../../src/services/work/work-tracker.js";
import { CorruptDatabaseFixture } from "../../fixtures/corrupt-database.fixture.js";
import { ModuleSourceFixture } from "../../fixtures/module-source.fixture.js";
import type { RawConnectionFixture } from "../../fixtures/raw-connection.fixture.js";
import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";
import { TextOutputFixture } from "../../fixtures/text-output.fixture.js";

@TestClass
export class RestoreDatabaseMethodTests {
  private static readonly BACKUP: string = "notes-daily-20261001T080000Z.sqlite";
  private static readonly MADE_AT: string = "2026-10-01T08:00:00.000Z";

  @TestMethod
  @TestData(false)
  @TestData(true)
  public restoresAtTheNextStartWhatAWindowAskedForAlsoBesideABackupWhoseRecordCannotBeRead(hasUnreadable: boolean): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RestoreDatabaseMethodTests.createPart(true))]);
      await RestoreDatabaseMethodTests.damageAsync(directory);
      const unreadable = path.join(directory.backupsFolder, "notes-before-update-20260901T080000Z.sqlite");
      if (hasUnreadable) {
        await writeFile(unreadable, "kept");
        await mkdir(`${unreadable}-record`);
      }
      const first = await fixture.startAsync(30_000, declarations);
      const failed = first.modules.report.modules.map(t => `${t.state} ${String(t.restorableFrom)}`).join();
      const offered = RestoreDatabaseMethodTests.describeActions(first);
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      const missing = await RestoreDatabaseMethodTests.askAsync(connection, "main:1", "2026-09-30T08:00:00.000Z");
      const other = await RestoreDatabaseMethodTests.askAsync(connection, "main:2", RestoreDatabaseMethodTests.MADE_AT, "clock");
      connection.sendMessages(RestoreDatabaseMethodTests.createRequest("main:3", RestoreDatabaseMethodTests.MADE_AT));
      const reason = await first.waitForStopAsync();
      const second = await fixture.startAsync(30_000, declarations);
      const restored = second.modules.report.modules.map(t => `${t.state} ${String(t.restorableFrom)}`).join();
      second.requestStop("test");
      await second.waitForStopAsync();

      Assert.areEqual(`${ModuleState.Failed} ${RestoreDatabaseMethodTests.MADE_AT}`, failed);
      Assert.areEqual(`Restore the backup: desktop.restoreDatabase {"module":"notes","backupMadeAt":"${RestoreDatabaseMethodTests.MADE_AT}"},`
        + "Open backups folder: desktop.openBackupsFolder null", offered);
      Assert.areEqual(`${FailureCode.NotFound},${FailureCode.NotFound}`, [missing, other].join());
      Assert.areEqual("restore", reason);
      Assert.areEqual(`${ModuleState.Active} null`, restored);
      Assert.isTrue(existsSync(path.join(directory.backupsFolder, RestoreDatabaseMethodTests.BACKUP)));
      Assert.areEqual(hasUnreadable, existsSync(unreadable));
    });
  }

  @TestMethod
  @TestData(true, "null 2026-10-01T08:00:00.000Z")
  @TestData(false, "null null")
  public tellsARunningModuleWhichBackupItsDamagedDatabaseCanBeRestoredFrom(settlesRestore: boolean, expected: string): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      const told = path.join(directory.root, "told.txt");
      await RestoreDatabaseMethodTests.damageAsync(directory, "items");
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RestoreDatabaseMethodTests.createPart(settlesRestore, [
        "    const tellAsync = async () => (await context.database.findRestorableAsync())?.toISOString() ?? null;",
        "    const before = await tellAsync();",
        "    try { context.database.readAll(\"SELECT name FROM items\"); } catch {}",
        `    writeFileSync(${JSON.stringify(told)}, \`\${before} \${await tellAsync()}\`);`
      ]))]);

      const host = await fixture.startAsync(30_000, declarations);
      const states = host.modules.report.modules.map(t => `${t.state} ${String(t.restorableFrom)}`).join();
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      await rename(path.join(directory.backupsFolder, RestoreDatabaseMethodTests.BACKUP), path.join(directory.root, "moved.sqlite"));
      connection.sendMessages(RestoreDatabaseMethodTests.createRequest("main:1", RestoreDatabaseMethodTests.MADE_AT));
      const refusal = (await connection.readAnswerAsync("main:1")).failure;
      host.requestStop("test");
      await host.waitForStopAsync();

      Assert.areEqual(`${ModuleState.Active} null`, states);
      Assert.areEqual(expected, await readFile(told, "utf8"));
      Assert.areEqual(`${FailureCode.NotFound} That backup can't be restored any more.`, `${String(refusal?.code)} ${String(refusal?.message)}`);
    });
  }

  @TestMethod
  public refusesARestoreWhileTheRestOfTheDatabasesFilesIsInAFolderNoRequestNames(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const database = fixture.dataDirectory.locateModuleDatabase("notes");
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RestoreDatabaseMethodTests.createPart(true))]);
      await RestoreDatabaseMethodTests.damageAsync(fixture.dataDirectory);
      const host = await fixture.startAsync(30_000, declarations);
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      await rename(database, `${database}-wal`);
      await writeFile(`${database}-restore`, "unreadable");

      const refused = await RestoreDatabaseMethodTests.askAsync(connection, "main:1", RestoreDatabaseMethodTests.MADE_AT);
      host.requestStop("test");
      await host.waitForStopAsync();

      Assert.areEqual(FailureCode.NotFound, refused);
      Assert.areEqual("unreadable", await readFile(`${database}-restore`, "utf8"));
      Assert.isTrue((await readFile(fixture.dataDirectory.runtimeLog, "utf8")).includes("so a new restore can't begin."));
    });
  }

  @TestMethod
  public restoresAlsoWhenTheRequestsFolderCannotBeFlushed(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RestoreDatabaseMethodTests.createPart(true))]);
      await RestoreDatabaseMethodTests.damageAsync(fixture.dataDirectory);
      const first = await fixture.startAsync(30_000, declarations);
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const flush = mock.method(FileFlush, "flushFolderAsync", (folder: string) =>
        folder === fixture.dataDirectory.backupsFolder ? Promise.resolve() : Promise.reject(new Error("the drive is busy")));

      connection.sendMessages(RestoreDatabaseMethodTests.createRequest("main:1", RestoreDatabaseMethodTests.MADE_AT));
      const reason = await first.waitForStopAsync();
      flush.mock.restore();
      const log = await readFile(fixture.dataDirectory.runtimeLog, "utf8");
      const second = await fixture.startAsync(30_000, declarations);
      const restored = second.modules.report.modules.map(t => t.state).join();
      second.requestStop("test");
      await second.waitForStopAsync();

      Assert.areEqual("restore", reason);
      Assert.areEqual(ModuleState.Active, restored);
      Assert.isTrue(log.includes("the drive is busy"));
    });
  }

  @TestMethod
  public offersNoRestoreForAModuleThatDoesNotSettleOne(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RestoreDatabaseMethodTests.createPart(false))]);
      await RestoreDatabaseMethodTests.damageAsync(fixture.dataDirectory);

      const host = await fixture.startAsync(30_000, declarations);
      const state = host.modules.report.modules.map(t => `${t.state} ${String(t.restorableFrom)}`).join();
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const offered = RestoreDatabaseMethodTests.describeActions(host);
      const refused = await RestoreDatabaseMethodTests.askAsync(connection, "main:1", RestoreDatabaseMethodTests.MADE_AT);
      host.requestStop("test");
      await host.waitForStopAsync();

      Assert.areEqual(`${ModuleState.Failed} null`, state);
      Assert.areEqual(FailureCode.NotFound, refused);
      Assert.areEqual("Open backups folder: desktop.openBackupsFolder null", offered);
    });
  }

  @TestMethod
  @TestData("missing")
  @TestData("unreadable")
  public offersNoRestoreWithoutABackupItCanFind(backups: string): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      await RestoreDatabaseMethodTests.damageAsync(directory, "items");
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RestoreDatabaseMethodTests.createPart(true, [
        `    rmSync(${JSON.stringify(directory.backupsFolder)}, { recursive: true });`,
        backups === "unreadable" ? `    writeFileSync(${JSON.stringify(directory.backupsFolder)}, "");` : String.empty,
        "    context.database.readAll(\"SELECT name FROM items\");"
      ]))]);

      const host = await fixture.startAsync(30_000, declarations);
      host.requestStop("test");
      await host.waitForStopAsync();
      const lines = (await readFile(directory.runtimeLog, "utf8")).split("\n");

      Assert.areEqual(`${ModuleState.Failed} null`, host.modules.report.modules.map(t => `${t.state} ${String(t.restorableFrom)}`).join());
      Assert.areEqual("notes's database is damaged", host.notifications.list.notifications.map(t => t.post.title).join());
      Assert.areEqual(String.empty, RestoreDatabaseMethodTests.describeActions(host));
      Assert.areEqual(backups === "unreadable", lines.some(t => t.includes("The runtime could not look for a checked backup in ")));
    });
  }

  @TestMethod
  @TestData("cli", 1)
  @TestData("main", null)
  public async refusesAnyoneButAWindow(client: string, window: number | null): Promise<void> {
    const asked: string[] = [];
    const method = RestoreDatabaseMethodTests.create(new WorkTracker(() => undefined), asked);

    const exception = await Assert.throwsAsync(
      () => method.handleAsync(RestoreDatabaseMethodTests.createContext([], client, window)), MethodFailureException);

    Assert.areEqual(FailureCode.Unauthorized, exception.failure.code);
    Assert.areEqual(String.empty, asked.join());
  }

  @TestMethod
  @TestData("nothing", "Ticking", false)
  @TestData("all", "Ticking", true)
  @TestData("all and one that ended", "Ticking", true)
  @TestData("the first", "Ticking,Ticking", false)
  @TestData("the first", "Ticking,Indexing", false)
  @TestData("the descriptions", "Ticking", false)
  public async stopsOnlyWorkThePersonAgreedToStop(agreed: string, running: string, isStopped: boolean): Promise<void> {
    const asked: string[] = [];
    const work = new WorkTracker(() => undefined);
    const items = running.split(",").map(t => work.begin(t));
    const method = RestoreDatabaseMethodTests.create(work, asked);
    const confirmed = new Map<string, readonly string[]>([
      ["all", work.ids], ["all and one that ended", [...work.ids, "ended"]], ["the first", work.ids.slice(0, 1)], ["the descriptions", work.descriptions]
    ]).get(agreed) ?? [];

    const answer = await RestoreDatabaseMethodTests.answerAsync(method, confirmed);

    Assert.areEqual(isStopped ? "null" : `Conflict ${JSON.stringify({ ids: items.map(t => t.id), descriptions: running.split(",") })}`, answer);
    Assert.areEqual(isStopped, items.every(t => t.signal.aborted));
    Assert.areEqual(isStopped ? `notes ${RestoreDatabaseMethodTests.MADE_AT},restore` : String.empty, asked.join());
  }

  @TestMethod
  @TestData("while the question is open")
  @TestData("while the restore is prepared")
  public async asksAgainWhenNewWorkWithTheSameDescriptionTookThePlaceOfTheOneAgreedTo(when: string): Promise<void> {
    const work = new WorkTracker(() => undefined);
    const stops: string[] = [];
    const agreed = work.begin("Indexing", "notes");
    const confirmed = work.ids;
    const replace = (): void => {
      agreed[Symbol.dispose]();
      work.begin("Indexing", "clock");
    };
    const method = new RestoreDatabaseMethod(work, async (_module, _madeAt, confirm, accept) => {
      if (when === "while the restore is prepared")
        replace();
      await Promise.resolve();
      confirm();
      accept();
      return true;
    }, t => void stops.push(t));
    if (when === "while the question is open")
      replace();

    const answer = await RestoreDatabaseMethodTests.answerAsync(method, confirmed);

    Assert.areEqual(`Conflict ${JSON.stringify({ ids: work.ids, descriptions: ["Indexing"] })}`, answer);
    Assert.areEqual(String.empty, stops.join());
    Assert.isFalse(work.begin("Later").signal.aborted);
  }

  @TestMethod
  public async asksAgainWhenWorkBeganWhileTheRestoreWasPrepared(): Promise<void> {
    const work = new WorkTracker(() => undefined);
    const stops: string[] = [];
    const items: WorkItem[] = [];
    const method = new RestoreDatabaseMethod(work, async (_module, _madeAt, confirm, accept) => {
      items.push(work.begin("Indexing"));
      await Promise.resolve();
      confirm();
      accept();
      return true;
    }, t => void stops.push(t));

    const answer = await RestoreDatabaseMethodTests.answerAsync(method, []);

    Assert.areEqual(`Conflict ${JSON.stringify({ ids: items.map(t => t.id), descriptions: ["Indexing"] })}`, answer);
    Assert.areEqual("false", items.map(t => t.signal.aborted).join());
    Assert.areEqual(String.empty, stops.join());
  }

  @TestMethod
  public async letsNothingBeginOnceItHasAccepted(): Promise<void> {
    const asked: string[] = [];
    const work = new WorkTracker(() => undefined);
    const method = RestoreDatabaseMethodTests.create(work, asked);

    await method.handleAsync(RestoreDatabaseMethodTests.createContext([]));
    const late = work.begin("Indexing");

    Assert.isTrue(late.signal.aborted);
  }

  private static describeActions(host: RuntimeHost): string {
    return host.notifications.list.notifications.flatMap(t => t.post.actions)
      .map(t => `${t.title}: ${t.command.name.text} ${JSON.stringify(t.command.commandArguments)}`).join();
  }

  private static create(work: WorkTracker, asked: string[]): RestoreDatabaseMethod {
    return new RestoreDatabaseMethod(work, (moduleId, madeAt, confirm, accept) => {
      confirm();
      accept();
      asked.push(`${moduleId} ${madeAt.toISOString()}`);
      return Promise.resolve(true);
    }, t => void asked.push(t));
  }

  private static async answerAsync(method: RestoreDatabaseMethod, confirmedWork: readonly string[]): Promise<string> {
    let answer: string;
    try {
      answer = String(await method.handleAsync(RestoreDatabaseMethodTests.createContext(confirmedWork)));
    }
    catch (error) {
      if (!(error instanceof MethodFailureException))
        throw error;
      answer = `${error.failure.code} ${JSON.stringify(error.failure.details)}`;
    }
    await new Promise<void>(resolve => {
      setImmediate(resolve);
    });
    return answer;
  }

  private static createContext(confirmedWork: readonly string[], client: string = "main", window: number | null = 1): RequestContext {
    const request = new RestoreDatabaseRequest("notes", RestoreDatabaseMethodTests.MADE_AT, confirmedWork);
    return new RequestContext(client, request.toJson(), new AbortController().signal, 1, window);
  }

  private static createRequest(id: string, madeAt: string, moduleId: string = "notes"): Request {
    return new Request(id, ShellMethods.restoreDatabase, new RestoreDatabaseRequest(moduleId, madeAt, []).toJson(), undefined, 1);
  }

  private static async askAsync(connection: RawConnectionFixture, id: string, madeAt: string, moduleId: string = "notes"): Promise<string> {
    connection.sendMessages(RestoreDatabaseMethodTests.createRequest(id, madeAt, moduleId));
    return String((await connection.readAnswerAsync(id)).failure?.code);
  }

  private static async damageAsync(directory: DataDirectory, table: string | null = null): Promise<void> {
    const database = directory.locateModuleDatabase("notes");
    (await ModuleDatabase.openAsync(directory, "notes", [new Migration("create-items", ["CREATE TABLE items (name TEXT) STRICT"])])).close();
    await mkdir(directory.backupsFolder, { recursive: true });
    const backup = path.join(directory.backupsFolder, RestoreDatabaseMethodTests.BACKUP);
    await copyFile(database, backup);
    await BackupRecord.writeAsync(backup, new TextOutputFixture());
    if (Object.isNull(table))
      await CorruptDatabaseFixture.breakHeaderAsync(database);
    else
      await CorruptDatabaseFixture.breakTableAsync(database, table);
  }

  private static createPart(settlesRestore: boolean, activation: readonly string[] = []): string {
    const api = pathToFileURL(path.join(path.dirname(RuntimeEntry.entryPath), "..", "api", "index.js")).href;
    return [
      `import { Migration } from ${JSON.stringify(api)};`,
      "import { rmSync, writeFileSync } from \"node:fs\";",
      "export class RuntimePart {",
      "  migrations = [new Migration(\"create-items\", [\"CREATE TABLE items (name TEXT) STRICT\"])];",
      `  settlesRestore = ${String(settlesRestore)};`,
      "  async activateAsync(context) {",
      ...activation,
      "  }",
      "  async deactivateAsync() {}",
      "}",
      String.empty
    ].join("\n");
  }
}
