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
import { Request, type Response, ShellMethods, WindowStateKey, WindowStateWrite } from "@noldova/desktop.protocol";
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

  private static readLayout(file: string): string {
    const database = new DatabaseSync(file, { readOnly: true });
    try {
      return String(database.prepare("SELECT layout FROM window_states WHERE device = ? AND window = ?").get("device-1", "main")?.["layout"]);
    }
    finally {
      database.close();
    }
  }
}
