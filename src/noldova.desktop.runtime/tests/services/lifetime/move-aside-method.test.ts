/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type EventEmitter, once } from "node:events";
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { FailureCode, QualifiedName, Request, ShellMethods, WindowStateKey, WindowStateWrite } from "@noldova/desktop.protocol";
import { OwnershipLock, RuntimeBuild, ShellDatabase } from "@noldova/desktop.runtime";

import { DataDirectoryInspector } from "../../../src/services/data-directory/data-directory-inspector.js";
import { DataFolder } from "../../../src/services/data-directory/data-folder.js";
import { DailyBackups } from "../../../src/services/database/daily-backups.js";
import { StartProgress } from "../../../src/services/lifetime/start-progress.js";
import { ModuleHost } from "../../../src/services/modules/module-host.js";
import { HeldFlushFixture } from "../../fixtures/held-flush.fixture.js";
import { ModuleSourceFixture } from "../../fixtures/module-source.fixture.js";
import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";

@TestClass
export class MoveAsideMethodTests {
  @TestMethod
  public refusesUntilDataFromBeforeTheShellIsMovedAside(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const root = fixture.dataDirectory.root;
      using held = new HeldFlushFixture(path.join(root, "desktop.sqlite"));
      await mkdir(root, { recursive: true });
      await writeFile(path.join(root, "noldova-desktop.db"), "old data");
      await fixture.startAsync();
      const expected = `{"code":"PreShellData","message":"This data directory holds data from a Noldova Desktop Sample release that predates the shell; move it aside to continue.","details":{"location":${JSON.stringify(root)}}}`;

      const { connection: refused, response: answer } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      refused.sendMessages(
        new Request("main:1", new QualifiedName("notes", "open"), null),
        new Request("main:2", ShellMethods.moveAside, null),
        new Request("main:3", ShellMethods.moveAside, null));
      const responses = [await refused.readResponseAsync(), await refused.readResponseAsync(), await refused.readResponseAsync()];
      await refused.waitForCloseAsync();
      const { connection: admitted, response: admission } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      admitted.sendMessages(new Request("main:4", ShellMethods.moveAside, null));
      const again = await admitted.readResponseAsync();
      const settledAtAnswer = held.settled;

      Assert.areEqual(expected, JSON.stringify(answer.failure?.toJson()));
      Assert.areEqual(expected, JSON.stringify(responses[0]?.failure?.toJson()));
      Assert.areEqual("main:2,main:3", responses.slice(1).map(t => t.id).sort().join(","));
      Assert.isFalse(responses.slice(1).some(t => t.hasFailed));
      Assert.isFalse(admission.hasFailed);
      Assert.isFalse(again.hasFailed);
      Assert.areEqual(0, settledAtAnswer, "the runtime answered while the new database's flush was still held");
      const key = new WindowStateKey("device-1", "main");
      admitted.sendMessages(new Request("main:5", ShellMethods.readWindowBounds, key.toJson()));
      Assert.areEqual("{\"value\":null}", JSON.stringify((await admitted.readResponseAsync()).payload));
      admitted.sendMessages(new Request("main:6", ShellMethods.writeWindowBounds, new WindowStateWrite(key, { width: 900, height: 600 }).toJson()));
      Assert.isFalse((await admitted.readResponseAsync()).hasFailed);
      admitted.sendMessages(new Request("main:7", ShellMethods.readWindowBounds, key.toJson()));
      Assert.areEqual("{\"value\":{\"width\":900,\"height\":600}}", JSON.stringify((await admitted.readResponseAsync()).payload));
      Assert.isTrue(existsSync(path.join(root, "desktop.sqlite")));
      Assert.isFalse(existsSync(path.join(root, "noldova-desktop.db")));
      const moved = (await readdir(fixture.root)).filter(t => t.startsWith("data-before-shell-"));
      Assert.areEqual(1, moved.length);
      Assert.areEqual("noldova-desktop.db", (await readdir(path.join(fixture.root, String(moved[0])))).join(","));
    });
  }

  @TestMethod
  public movesAsideAgainAfterAFailedMove(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const root = fixture.dataDirectory.root;
      await mkdir(root, { recursive: true });
      await writeFile(path.join(root, "noldova-desktop.db"), "old data");
      const now = Date.now();
      const taken = Array.from({ length: 120 }, (_, index) => path.join(fixture.root, `data-before-shell-${new Date(now + (index - 1) * 1_000).toISOString().replace(/[-:]|\.\d+/gu, String.empty)}`));
      await Promise.all(taken.map(t => writeFile(t, String.empty)));
      await fixture.startAsync();

      const { connection: first } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      first.sendMessages(new Request("main:1", ShellMethods.moveAside, null));
      const failed = await first.readResponseAsync();
      await Promise.all(taken.map(t => rm(t)));
      const { connection: second } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      second.sendMessages(new Request("main:2", ShellMethods.moveAside, null));
      const retried = await second.readResponseAsync();

      Assert.isTrue(failed.hasFailed);
      Assert.isFalse(retried.hasFailed, JSON.stringify(retried.failure?.toJson()));
      Assert.isFalse(existsSync(path.join(root, "noldova-desktop.db")));
      const moved = (await readdir(fixture.root)).filter(t => t.startsWith("data-before-shell-"));
      Assert.areEqual(1, moved.length);
      Assert.areEqual("noldova-desktop.db", (await readdir(path.join(fixture.root, String(moved[0])))).join(","));
    });
  }

  @TestMethod
  public movesTheDataAndLogsItWhenTheNewFolderCannotBeMadePrivate(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const root = await MoveAsideMethodTests.writeOldDataAsync(fixture);
      const host = await fixture.startAsync();
      const closed: string[] = [];
      const closing = mock.method(DataFolder, "closeAsync", (folder: string) => {
        closed.push(folder);
        return Promise.resolve("The new folder stays open.");
      });
      try {
        const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
        connection.sendMessages(new Request("main:1", ShellMethods.moveAside, null));
        const answer = await connection.readResponseAsync();

        Assert.isFalse(answer.hasFailed, JSON.stringify(answer.failure?.toJson()));
      }
      finally {
        closing.mock.restore();
      }
      host.requestStop("test");
      await host.waitForStopAsync();

      const moved = (await readdir(fixture.root)).filter(t => t.startsWith("data-before-shell-"));
      Assert.areEqual(1, moved.length);
      Assert.areEqual("noldova-desktop.db", (await readdir(path.join(fixture.root, String(moved[0])))).join(","));
      Assert.isFalse(existsSync(path.join(root, "noldova-desktop.db")));
      Assert.areEqual(path.join(fixture.root, String(moved[0])), closed.join());
      Assert.areEqual(2, (await readFile(fixture.dataDirectory.runtimeLog, "utf8")).split("The new folder stays open.").length);
    });
  }

  @TestMethod
  public opensNoDatabaseWhenItStopsWhileItMovesTheDataAside(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const root = await MoveAsideMethodTests.writeOldDataAsync(fixture);
      const moving = Promise.withResolvers<void>();
      const released = Promise.withResolvers<void>();
      const moved = Promise.withResolvers<void>();
      const { moveAsideAsync } = DataDirectoryInspector;
      const daily = mock.method(DailyBackups.prototype, "start");
      const move = mock.method(DataDirectoryInspector, "moveAsideAsync", async (...values: Parameters<typeof moveAsideAsync>) => {
        moving.resolve();
        await released.promise;
        const folder = await moveAsideAsync.apply(DataDirectoryInspector, values);
        moved.resolve();
        return folder;
      });
      const open = mock.method(ShellDatabase, "openAsync");
      try {
        const host = await fixture.startAsync();
        await MoveAsideMethodTests.askAsync(fixture);
        await moving.promise;
        host.requestStop("test");
        released.resolve();
        await host.waitForStopAsync();
        await moved.promise;
        await new Promise<void>(resolve => {
          setImmediate(resolve);
        });
      }
      finally {
        daily.mock.restore();
        move.mock.restore();
        open.mock.restore();
      }

      Assert.areEqual(0, daily.mock.callCount(), "a stopped runtime starts no daily backups");
      Assert.areEqual(0, open.mock.callCount(), "a stopped runtime opens no new database");
      Assert.isFalse(existsSync(path.join(root, "noldova-desktop.db")), "the move that had begun is finished");
      Assert.isFalse(existsSync(path.join(root, "desktop.sqlite")));
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
    });
  }

  @TestMethod
  public closesTheNewDatabaseAndActivatesNoModuleWhenItStopsWhileTheDatabaseOpens(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const root = await MoveAsideMethodTests.writeOldDataAsync(fixture);
      const opening = Promise.withResolvers<void>();
      const released = Promise.withResolvers<void>();
      const { openAsync } = ShellDatabase;
      const daily = mock.method(DailyBackups.prototype, "start");
      const activation = mock.method(ModuleHost.prototype, "activateAsync");
      const close = mock.method(ShellDatabase.prototype, "close");
      const open = mock.method(ShellDatabase, "openAsync", async (...values: Parameters<typeof openAsync>) => {
        const database = await openAsync.apply(ShellDatabase, values);
        opening.resolve();
        await released.promise;
        return database;
      });
      try {
        const host = await fixture.startAsync();
        await MoveAsideMethodTests.askAsync(fixture);
        await opening.promise;
        host.requestStop("test");
        released.resolve();
        await host.waitForStopAsync();
      }
      finally {
        daily.mock.restore();
        activation.mock.restore();
        close.mock.restore();
        open.mock.restore();
      }

      Assert.areEqual(0, daily.mock.callCount(), "a stopped runtime starts no daily backups");
      Assert.areEqual(0, activation.mock.callCount(), "a stopped runtime activates no module");
      Assert.areEqual(1, close.mock.callCount(), "the stop closes the new database");
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
      await rm(root, { recursive: true });
      Assert.isFalse(existsSync(root));
    });
  }

  @TestMethod
  public deactivatesTheModulesAlreadyActiveWhenItStopsWhileTheModulesActivate(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const root = await MoveAsideMethodTests.writeOldDataAsync(fixture);
      const signals: EventEmitter = process;
      const seen: string[] = [];
      const see = (text: string): number => seen.push(text);
      signals.on("move-aside-part", see);
      const activating = once(signals, "move-aside-activating");
      const daily = mock.method(DailyBackups.prototype, "start");
      const close = mock.method(ShellDatabase.prototype, "close");
      try {
        const host = await fixture.startAsync(30_000, await fixture.writeModulesAsync([
          new ModuleSourceFixture("first", MoveAsideMethodTests.createPart("first", String.empty)),
          new ModuleSourceFixture("held", MoveAsideMethodTests.createPart("held",
            "const allowed = new Promise(resolve => process.once(\"move-aside-may-go-on\", resolve)); process.emit(\"move-aside-activating\"); await allowed;")),
          new ModuleSourceFixture("last", MoveAsideMethodTests.createPart("last", String.empty))
        ]));
        await MoveAsideMethodTests.askAsync(fixture);
        await activating;
        host.requestStop("test");
        signals.emit("move-aside-may-go-on");
        await host.waitForStopAsync();
      }
      finally {
        signals.off("move-aside-part", see);
        daily.mock.restore();
        close.mock.restore();
      }

      Assert.areEqual("first on,held on,held off,first off", seen.join(","));
      Assert.areEqual(0, daily.mock.callCount(), "a stopped runtime starts no daily backups");
      Assert.areEqual(1, close.mock.callCount(), "the stop closes the new database");
      Assert.isFalse(OwnershipLock.isOwned(fixture.dataDirectory));
      await rm(root, { recursive: true });
      Assert.isFalse(existsSync(root));
    });
  }

  @TestMethod
  public leavesTheDataWhenItIsAskedToMoveItAfterAStopHasBegun(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const root = await MoveAsideMethodTests.writeOldDataAsync(fixture);
      const host = await fixture.startAsync();
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const released = Promise.withResolvers<void>();
      const { endAsync } = StartProgress.prototype;
      const ending = mock.method(StartProgress.prototype, "endAsync", async function(this: StartProgress): Promise<void> {
        await released.promise;
        await endAsync.call(this);
      });
      try {
        host.requestStop("test");
        connection.sendMessages(new Request("main:1", ShellMethods.moveAside, null));
        const answer = await connection.readResponseAsync();
        released.resolve();
        await host.waitForStopAsync();

        Assert.areEqual(FailureCode.Unavailable, answer.failure?.code);
        Assert.areEqual("The runtime is stopping, so the data was not moved aside.", answer.failure?.message);
      }
      finally {
        ending.mock.restore();
      }

      Assert.isTrue(existsSync(path.join(root, "noldova-desktop.db")), "the data stays where it was");
      Assert.isFalse(existsSync(path.join(root, "desktop.sqlite")));
    });
  }

  private static async writeOldDataAsync(fixture: RuntimeHostFixture): Promise<string> {
    const root = fixture.dataDirectory.root;
    await mkdir(root, { recursive: true });
    await writeFile(path.join(root, "noldova-desktop.db"), "old data");
    return root;
  }

  private static async askAsync(fixture: RuntimeHostFixture): Promise<void> {
    const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
    connection.sendMessages(new Request("main:1", ShellMethods.moveAside, null));
  }

  private static createPart(name: string, activation: string): string {
    return `export class RuntimePart { async activateAsync() { ${activation} process.emit("move-aside-part", "${name} on"); } `
      + `async deactivateAsync() { process.emit("move-aside-part", "${name} off"); } }`;
  }
}
