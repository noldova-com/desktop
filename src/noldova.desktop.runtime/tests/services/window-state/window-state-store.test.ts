/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile } from "node:fs/promises";
import { DatabaseSync } from "node:sqlite";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { Request, type Response, ShellMethods, WindowStateKey, WindowStateWrite, WindowStateWrites } from "@noldova/desktop.protocol";
import { RuntimeBuild } from "@noldova/desktop.runtime";

import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";

@TestClass
export class WindowStateStoreTests {
  @TestMethod
  public keepsWindowStateAcrossRuntimes(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const first = await fixture.startAsync();
      const { connection: writer } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const key = new WindowStateKey("device-1", "main");
      writer.sendMessages(new Request("main:1", ShellMethods.writeWindowBounds, new WindowStateWrite(key, { width: 900, height: 600 }).toJson()));
      await writer.readResponseAsync();
      first.requestStop("test");
      await first.waitForStopAsync();

      await fixture.startAsync();
      const { connection: reader } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      reader.sendMessages(new Request("main:2", ShellMethods.readWindowBounds, key.toJson()));

      Assert.areEqual("{\"value\":{\"width\":900,\"height\":600}}", JSON.stringify((await reader.readResponseAsync()).payload));
    });
  }

  @TestMethod
  public answersALayoutWriteAndItsReadWhileAnotherConnectionHoldsTheDatabaseAndSavesTheWriteOnceItLetsGo(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const key = new WindowStateKey("device-1", "main");
      const holder = new DatabaseSync(fixture.dataDirectory.shellDatabase);
      let responses: Map<string, Response>;
      try {
        holder.exec("BEGIN IMMEDIATE");
        connection.sendMessages(
          new Request("main:1", ShellMethods.writeWindowLayout, new WindowStateWrite(key, { split: 2 }).toJson()),
          new Request("main:2", ShellMethods.readWindowLayout, key.toJson()));
        responses = await RuntimeHostFixture.readResponsesAsync(connection, 2);
      }
      finally {
        holder.exec("COMMIT");
        holder.close();
      }
      host.requestStop("test");
      await host.waitForStopAsync();

      Assert.isFalse(responses.get("main:1")?.hasFailed ?? true, JSON.stringify(responses.get("main:1")?.failure));
      Assert.areEqual("{\"value\":{\"split\":2}}", JSON.stringify(responses.get("main:2")?.payload));
      Assert.areEqual("{\"split\":2}", WindowStateStoreTests.readLayout(fixture.dataDirectory.shellDatabase));
    });
  }

  @TestMethod
  public answersAWriteItCouldNotSaveAndLogsIt(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const side = new DatabaseSync(fixture.dataDirectory.shellDatabase);
      try {
        side.exec("DROP TABLE window_states");
      }
      finally {
        side.close();
      }

      const response = await RuntimeHostFixture.callAsync(connection, "main:1", ShellMethods.writeWindowLayout,
        new WindowStateWrite(new WindowStateKey("device-1", "main"), { split: 1 }).toJson());
      host.requestStop("test");
      await host.waitForStopAsync();

      const log = await readFile(fixture.dataDirectory.runtimeLog, "utf8");
      Assert.isFalse(response.hasFailed);
      Assert.isTrue(log.includes("The runtime could not save the state of window main, so it opens as it was last saved: no such table: window_states"), log);
    });
  }

  @TestMethod
  public answersLayoutsWrittenTogetherOnlyOnceTheyAreSavedAfterEveryEarlierWrite(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await fixture.startAsync();
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const [main, other] = [new WindowStateKey("device-1", "main"), new WindowStateKey("device-1", "window-2")];
      const holder = new DatabaseSync(fixture.dataDirectory.shellDatabase);
      let first: Map<string, Response>;
      const saved = [WindowStateStoreTests.readLayout(fixture.dataDirectory.shellDatabase)];
      try {
        holder.exec("BEGIN IMMEDIATE");
        connection.sendMessages(
          new Request("main:1", ShellMethods.writeWindowLayout, new WindowStateWrite(main, { tabs: 2 }).toJson()),
          new Request("main:2", ShellMethods.writeWindowLayout, new WindowStateWrite(other, { tabs: 0 }).toJson()),
          new Request("main:3", ShellMethods.writeWindowLayouts, new WindowStateWrites([new WindowStateWrite(main, { tabs: 1 }), new WindowStateWrite(other, { tabs: 1 })]).toJson()),
          new Request("main:4", ShellMethods.readWindowLayout, main.toJson()));
        first = await RuntimeHostFixture.readResponsesAsync(connection, 3);
        saved.push(WindowStateStoreTests.readLayout(fixture.dataDirectory.shellDatabase));
      }
      finally {
        holder.exec("COMMIT");
        holder.close();
      }
      const answer = await connection.readResponseAsync();
      saved.push(...["main", "window-2"].map(t => WindowStateStoreTests.readLayout(fixture.dataDirectory.shellDatabase, t)));

      Assert.areEqual("main:1,main:2,main:4", [...first.keys()].sort((a, b) => a.localeCompare(b)).join(","));
      Assert.areEqual("main:3,false", [answer.id, answer.hasFailed].join(","));
      Assert.areEqual("undefined|undefined|{\"tabs\":1}|{\"tabs\":1}", saved.join("|"));
    });
  }

  @TestMethod
  public savesNoneOfTheLayoutsWrittenTogetherWhenOneCannotBeSavedAndSaysSo(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await fixture.startAsync();
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const [main, other] = [new WindowStateKey("device-1", "main"), new WindowStateKey("device-1", "window-2")];
      const writeAsync = (id: string, tabs: number): Promise<Response> => RuntimeHostFixture.callAsync(connection, id, ShellMethods.writeWindowLayouts,
        new WindowStateWrites([new WindowStateWrite(main, { tabs }), new WindowStateWrite(other, { tabs })]).toJson());
      await writeAsync("main:1", 2);
      const side = new DatabaseSync(fixture.dataDirectory.shellDatabase);
      try {
        side.exec("CREATE TRIGGER refuse BEFORE UPDATE ON window_states WHEN NEW.window = 'window-2' BEGIN SELECT RAISE(ABORT, 'refused'); END");
      }
      finally {
        side.close();
      }

      const response = await writeAsync("main:2", 1);
      const read = await RuntimeHostFixture.callAsync(connection, "main:3", ShellMethods.readWindowLayout, main.toJson());

      Assert.areEqual("Internal: The runtime could not save the windows' states, so each stays as it was last saved: refused", `${String(response.failure?.code)}: ${String(response.failure?.message)}`);
      Assert.areEqual("{\"value\":{\"tabs\":2}}", JSON.stringify(read.payload));
      Assert.areEqual("{\"tabs\":2}|{\"tabs\":2}", ["main", "window-2"].map(t => WindowStateStoreTests.readLayout(fixture.dataDirectory.shellDatabase, t)).join("|"));
    });
  }

  @TestMethod
  public storesEachKindInItsOwnColumn(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const { connection: writer } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const key = new WindowStateKey("device-1", "main");
      writer.sendMessages(
        new Request("main:1", ShellMethods.writeWindowBounds, new WindowStateWrite(key, { width: 900 }).toJson()),
        new Request("main:2", ShellMethods.writeWindowLayout, new WindowStateWrite(key, { split: 1 }).toJson()));
      await writer.readResponseAsync();
      await writer.readResponseAsync();
      host.requestStop("test");
      await host.waitForStopAsync();

      const database = new DatabaseSync(fixture.dataDirectory.shellDatabase, { readOnly: true });
      try {
        const row = database.prepare("SELECT bounds, layout FROM window_states WHERE device = ? AND window = ?").get("device-1", "main");
        Assert.areEqual("{\"width\":900}|{\"split\":1}", `${String(row?.["bounds"])}|${String(row?.["layout"])}`);
      }
      finally {
        database.close();
      }
    });
  }

  private static readLayout(file: string, window: string = "main"): string {
    const database = new DatabaseSync(file, { readOnly: true });
    try {
      return String(database.prepare("SELECT layout FROM window_states WHERE device = ? AND window = ?").get("device-1", window)?.["layout"]);
    }
    finally {
      database.close();
    }
  }
}
