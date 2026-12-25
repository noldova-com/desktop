/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { NotificationState, NotificationsQuery, ShellMethods } from "@noldova/desktop.protocol";
import { RuntimeBuild } from "@noldova/desktop.runtime";

import { RequestContext } from "../../../src/models/request-context.js";
import { NotificationCenter } from "../../../src/services/notifications/notification-center.js";
import { NotificationSettings } from "../../../src/services/notifications/notification-settings.js";
import { NotificationsMethod } from "../../../src/services/notifications/notifications-method.js";
import { ModuleSourceFixture } from "../../fixtures/module-source.fixture.js";
import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";

@TestClass
export class NotificationsMethodTests {
  @TestMethod
  public listsTheNotificationsADeviceShowsWithItsQuietStateAndSequence(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("clock", RuntimeHostFixture.createNotificationPart())]));
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      const listed = await RuntimeHostFixture.callAsync(connection, "main:1", ShellMethods.notifications, new NotificationsQuery("laptop").toJson());
      host.requestStop("test");
      await host.waitForStopAsync();

      const state = NotificationState.fromJson(listed.payload);
      const synced = state.notifications[0]?.id ?? String.empty;
      Assert.isTrue(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(synced));
      Assert.areEqual("synced:Synced|false|1", `${state.notifications.map(t => `${t.id === synced ? "synced" : t.id}:${t.post.title}`).join(",")}|${String(state.isDoNotDisturb)}|${state.sequence}`);
    });
  }

  @TestMethod
  public async tellsOfAWindowsReadButNotOfTheTrays(): Promise<void> {
    let reads = 0;
    const method = new NotificationsMethod(new NotificationCenter(() => undefined, () => new Date(0), () => "1"), new NotificationSettings(null), () => {
      reads += 1;
    });
    const readAsync = async (window: number | null): Promise<number> => {
      await method.handleAsync(new RequestContext("main", new NotificationsQuery("laptop").toJson(), new AbortController().signal, 1, window));
      return reads;
    };

    const tray = await readAsync(null);
    const window = await readAsync(3);

    Assert.areEqual("0 1", `${tray} ${window}`);
  }
}
