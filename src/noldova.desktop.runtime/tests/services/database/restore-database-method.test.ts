/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { copyFile, mkdir, readFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { FailureCode, ModuleState, Request, RestoreDatabaseRequest, ShellMethods, StopPolicy } from "@noldova/desktop.protocol";
import { type DataDirectory, Migration, ModuleDatabase, RequestContext, RuntimeBuild, RuntimeEntry, type RuntimeHost } from "@noldova/desktop.runtime";

import { MethodFailureException } from "../../../src/exceptions/method-failure.exception.js";
import { BackupRecord } from "../../../src/services/database/backup-record.js";
import { RestoreDatabaseMethod } from "../../../src/services/database/restore-database-method.js";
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
  public restoresAtTheNextStartWhatAWindowAskedFor(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const directory = fixture.dataDirectory;
      const declarations = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RestoreDatabaseMethodTests.createPart(true))]);
      await RestoreDatabaseMethodTests.damageAsync(directory);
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
      () => method.handleAsync(RestoreDatabaseMethodTests.createContext(StopPolicy.StopWork, client, window)), MethodFailureException);

    Assert.areEqual(FailureCode.Unauthorized, exception.failure.code);
    Assert.areEqual(String.empty, asked.join());
  }

  @TestMethod
  public async asksFirstWhenSomethingRunsAndThenEndsIt(): Promise<void> {
    const asked: string[] = [];
    const work = new WorkTracker(() => undefined);
    const running = work.begin("Ticking");
    const method = RestoreDatabaseMethodTests.create(work, asked);

    const exception = await Assert.throwsAsync(
      () => method.handleAsync(RestoreDatabaseMethodTests.createContext(StopPolicy.IfIdle)), MethodFailureException);
    const before = asked.join();
    await method.handleAsync(RestoreDatabaseMethodTests.createContext(StopPolicy.StopWork));
    await new Promise<void>(resolve => {
      setImmediate(resolve);
    });

    Assert.areEqual(`${FailureCode.Conflict} {"descriptions":["Ticking"]}`, `${exception.failure.code} ${JSON.stringify(exception.failure.details)}`);
    Assert.areEqual(String.empty, before);
    Assert.isTrue(running.signal.aborted);
    Assert.areEqual(`notes ${RestoreDatabaseMethodTests.MADE_AT},restore`, asked.join());
  }

  private static describeActions(host: RuntimeHost): string {
    return host.notifications.list.notifications.flatMap(t => t.post.actions)
      .map(t => `${t.title}: ${t.command.name.text} ${JSON.stringify(t.command.commandArguments)}`).join();
  }

  private static create(work: WorkTracker, asked: string[]): RestoreDatabaseMethod {
    return new RestoreDatabaseMethod(work, (moduleId, madeAt) => {
      asked.push(`${moduleId} ${madeAt.toISOString()}`);
      return Promise.resolve(true);
    }, t => void asked.push(t));
  }

  private static createContext(policy: StopPolicy, client: string = "main", window: number | null = 1): RequestContext {
    const request = new RestoreDatabaseRequest("notes", RestoreDatabaseMethodTests.MADE_AT, policy);
    return new RequestContext(client, request.toJson(), new AbortController().signal, 1, window);
  }

  private static createRequest(id: string, madeAt: string, moduleId: string = "notes"): Request {
    return new Request(id, ShellMethods.restoreDatabase, new RestoreDatabaseRequest(moduleId, madeAt, StopPolicy.IfIdle).toJson(), undefined, 1);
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
