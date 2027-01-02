/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { FailureCode, NotificationBroadcast, NotificationState, NotificationsQuery, QualifiedName, Request, type Response, SettingKey, SettingValue, ShellEvents, ShellMethods, StopPolicy, StopRequest } from "@noldova/desktop.protocol";
import { PermissionDecision, PermissionOption, type PermissionOutcome, RuntimeBuild, type RuntimeHost, ToolDescriptor, ToolRisk, ToolSession } from "@noldova/desktop.runtime";

import { ShellSaves } from "../../../src/services/database/shell-saves.js";
import { HeldWriterFixture } from "../../fixtures/held-writer.fixture.js";
import { ModuleLogFixture } from "../../fixtures/module-log.fixture.js";
import { PermissionAnswererFixture } from "../../fixtures/permission-answerer.fixture.js";
import type { RawConnectionFixture } from "../../fixtures/raw-connection.fixture.js";
import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";
import { WaitFixture } from "../../fixtures/wait.fixture.js";

@TestClass
export class RuntimeHostSettingsTests {
  private static readonly WAIT_LIMIT: number = 30_000;
  private static readonly MODE: SettingKey = new SettingKey(QualifiedName.parse("desktop.mode"));
  private static readonly DELETE: ToolDescriptor = new ToolDescriptor({
    name: "notes_delete",
    description: "Deletes a note.",
    inputSchema: { type: "object" },
    risk: { default: ToolRisk.Medium, maximum: ToolRisk.Medium },
    deadline: { default: 2_000, maximum: 5_000 },
    isResumable: true
  }, ["notes_delete"]);

  @TestMethod
  public savesAndAnswersTheChangesItReceivedBeforeTheStopThenClosesTheConnectionThoughTheSaveIsSlow(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      using held = new HeldWriterFixture();
      const host = await fixture.startAsync(30_000, await fixture.writeModulesAsync([]));
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      await RuntimeHostSettingsTests.changeAndStopAsync(connection, held);
      held.release();
      const answers = [await connection.readAnswerAsync("main:2"), await connection.readAnswerAsync("main:3")];
      await connection.waitForEndAsync();
      await host.waitForStopAsync();

      Assert.areEqual("false,false", answers.map(t => String(t.hasFailed)).join(","));
      Assert.areEqual("\"Dark\"", RuntimeHostSettingsTests.readMode(fixture));
    });
  }

  @TestMethod
  public answersAChangeThatFailsToSaveAtTheStopAndTellsThePersonBeforeItClosesTheConnection(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      using held = new HeldWriterFixture();
      const host = await fixture.startAsync(30_000, await fixture.writeModulesAsync([]));
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      await RuntimeHostFixture.callAsync(connection, "main:1", ShellMethods.setSetting, new SettingValue(RuntimeHostSettingsTests.MODE, "System").toJson());

      await RuntimeHostSettingsTests.changeAndStopAsync(connection, held);
      held.fail();
      held.release();
      const answers: readonly Response[] = [await connection.readAnswerAsync("main:2"), await connection.readAnswerAsync("main:3")];
      const { events } = await RuntimeHostFixture.readMessagesAsync(connection, connection.frameCount);
      held.recover();
      await host.waitForStopAsync();

      Assert.areEqual("Internal,Internal", answers.map(t => t.failure?.code ?? FailureCode.Cancelled).join(","));
      const notices = events.filter(t => t.name.equals(ShellEvents.notifications)).flatMap(t => NotificationBroadcast.fromJson(t.payload).notifications);
      Assert.areEqual("desktop.settingNotSaved: Back to the last saved value: Mode (Appearance).", [...new Set(notices.map(t => `${t.post.kind.text}: ${String(t.post.text)}`))].join("|"));
      Assert.isTrue(RuntimeHostSettingsTests.readMode(fixture) !== "\"Dark\"");
    });
  }

  @TestMethod
  public tellsTheNextStartOnceOfAChangeThatFailedToSaveAtTheStop(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      using held = new HeldWriterFixture();
      const record = path.join(fixture.dataDirectory.logsFolder, "unsaved-settings.json");
      const first = await fixture.startAsync(30_000, await fixture.writeModulesAsync([]));
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      await RuntimeHostSettingsTests.changeAndStopAsync(connection, held);
      held.fail();
      held.release();
      await first.waitForStopAsync();
      held.recover();
      const isKept = existsSync(record);

      const next = await fixture.startAsync(30_000, await fixture.writeModulesAsync([]));
      await fixture.handshakeAsync("cli", RuntimeBuild.identity);
      const isKeptForACommandLine = existsSync(record);
      const app = (await fixture.handshakeAsync("main", RuntimeBuild.identity)).connection;
      const query = new NotificationsQuery("laptop").toJson();
      const read = async (id: string, window?: number): Promise<NotificationState> => {
        app.sendMessages(new Request(id, ShellMethods.notifications, query, undefined, window));
        return NotificationState.fromJson((await app.readAnswerAsync(id)).payload);
      };
      await read("main:1");
      const isKeptForTheTray = existsSync(record);
      const firstRead = await read("main:2", 1);
      const isTold = await WaitFixture.untilAsync(() => next.notifications.list.notifications.length === 1, RuntimeHostSettingsTests.WAIT_LIMIT, 1);
      const isNew = next.notifications.list.notifications.every(t => t.sequence > firstRead.sequence);
      await read("main:3", 1);
      const told = next.notifications.list.notifications.map(t => `${t.post.title}: ${String(t.post.text)}`).join("|");
      next.requestStop("test");
      await next.waitForStopAsync();

      Assert.areEqual("true true true 0 true true false", [isKept, isKeptForACommandLine, isKeptForTheTray, firstRead.notifications.length, isTold, isNew, existsSync(record)].join(" "));
      Assert.areEqual("Couldn't save a setting: Back to the last saved value: Mode (Appearance).", told);
    });
  }

  @TestMethod
  public stillSavesADeniedPermissionItOwesWhenAChangeOfASettingFailsAtTheStop(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      using held = new HeldWriterFixture();
      const host = await fixture.startAsync();
      const permissions = host.modules.tools.permissions;
      mock.method(permissions, "requirePermissionsModule", () => undefined);
      permissions.registerAnswerer("notes", new PermissionAnswererFixture(() => Promise.resolve(PermissionDecision.DeniedAlways)), new ModuleLogFixture());
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      held.fail(1);
      await RuntimeHostSettingsTests.denyAsync(host);
      const isOwed = await WaitFixture.untilAsync(() => host.notifications.list.notifications.length === 1, RuntimeHostSettingsTests.WAIT_LIMIT, 1);

      await RuntimeHostSettingsTests.changeAndStopAsync(connection, held);
      held.fail(1);
      held.release();
      await host.waitForStopAsync();

      Assert.isTrue(isOwed);
      Assert.areEqual("one DeniedAlways", RuntimeHostSettingsTests.readPermissions(fixture));
    });
  }

  @TestMethod
  public savesADeniedPermissionWhoseFirstSaveFailsWhileTheRuntimeStops(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      using held = new HeldWriterFixture();
      const host = await fixture.startAsync();
      const permissions = host.modules.tools.permissions;
      mock.method(permissions, "requirePermissionsModule", () => undefined);
      permissions.registerAnswerer("notes", new PermissionAnswererFixture(() => Promise.resolve(PermissionDecision.DeniedAlways)), new ModuleLogFixture());
      held.hold();
      await RuntimeHostSettingsTests.denyAsync(host);
      const isHeld = await held.waitUntilHeldAsync();

      const finishing = mock.method(ShellSaves.prototype, "finishAsync");
      try {
        host.requestStop("test");
        Assert.isTrue(await WaitFixture.untilAsync(() => finishing.mock.callCount() > 0, RuntimeHostSettingsTests.WAIT_LIMIT, 1));
      }
      finally {
        finishing.mock.restore();
      }
      held.fail(1);
      held.release();
      await host.waitForStopAsync();

      Assert.isTrue(isHeld);
      Assert.areEqual("one DeniedAlways", RuntimeHostSettingsTests.readPermissions(fixture));
    });
  }

  private static denyAsync(host: RuntimeHost): Promise<PermissionOutcome> {
    return host.modules.tools.permissions.requestAsync("notes", RuntimeHostSettingsTests.DELETE, new ModuleLogFixture(), new ToolSession("session-1", "one", {}, host.modules.tools), {
      action: "notes.deleteItem",
      title: "Delete the note Plans",
      details: [],
      risk: ToolRisk.Medium,
      options: [PermissionOption.AllowOnce, PermissionOption.DenyAlways]
    }, new AbortController().signal);
  }

  private static readPermissions(fixture: RuntimeHostFixture): string {
    using database = new DatabaseSync(fixture.dataDirectory.shellDatabase, { readOnly: true });
    return database.prepare("SELECT scope, decision FROM remembered_permissions").all().map(t => `${String(t["scope"])} ${String(t["decision"])}`).join(",");
  }

  private static async changeAndStopAsync(connection: RawConnectionFixture, held: HeldWriterFixture): Promise<void> {
    const finishing = mock.method(ShellSaves.prototype, "finishAsync");
    try {
      held.hold();
      connection.sendMessages(...["Light", "Dark"].map((t, u) => new Request(`main:${u + 2}`, ShellMethods.setSetting, new SettingValue(RuntimeHostSettingsTests.MODE, t).toJson())),
        new Request("main:4", ShellMethods.stop, new StopRequest(StopPolicy.StopWork).toJson()));
      const stop = await connection.readAnswerAsync("main:4");
      Assert.isFalse(stop.hasFailed);
      Assert.isTrue(await held.waitUntilHeldAsync());
      Assert.isTrue(await WaitFixture.untilAsync(() => finishing.mock.callCount() > 0, RuntimeHostSettingsTests.WAIT_LIMIT, 1));
    }
    finally {
      finishing.mock.restore();
    }
  }

  private static readMode(fixture: RuntimeHostFixture): string {
    using database = new DatabaseSync(fixture.dataDirectory.shellDatabase, { readOnly: true });
    return String(database.prepare("SELECT value FROM setting_values WHERE name = 'desktop.mode' AND scope_name = ''").get()?.["value"]);
  }
}
