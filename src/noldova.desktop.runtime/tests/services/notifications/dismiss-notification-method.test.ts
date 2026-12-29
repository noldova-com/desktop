/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { NotificationBroadcast, NotificationPost, NotificationReference, NotificationSeverity, NotificationState, NotificationsQuery, QualifiedName, Request, ShellMethods } from "@noldova/desktop.protocol";
import { RuntimeBuild } from "@noldova/desktop.runtime";

import { EventAndResponseFixture } from "../../fixtures/event-and-response.fixture.js";
import { ModuleSourceFixture } from "../../fixtures/module-source.fixture.js";
import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";

@TestClass
export class DismissNotificationMethodTests {
  @TestMethod
  public dismissesAPostedNotificationAndAnswersAGoneOneWithoutAFailure(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("clock", RuntimeHostFixture.createNotificationPart())]));
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);

      const { synced, posted: postedId } = await RuntimeHostFixture.listAndPostAsync(connection);
      connection.sendMessages(new Request("main:3", ShellMethods.dismissNotification, new NotificationReference(postedId).toJson()));
      const dismissed = await EventAndResponseFixture.readAsync(connection);
      const again = await RuntimeHostFixture.callAsync(connection, "main:4", ShellMethods.dismissNotification, new NotificationReference(postedId).toJson());
      host.requestStop("test");
      await host.waitForStopAsync();

      Assert.areEqual("synced:Synced|null|null", `${RuntimeHostFixture.formatTitles(dismissed.event.payload, synced, postedId)}|${JSON.stringify(dismissed.response.payload)}|${JSON.stringify(again.payload)}`);
    });
  }

  @TestMethod
  public leavesALaterPostOfTheSameKindAndKeyToTheReferenceItsOwnPostGave(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync(30_000, await fixture.writeModulesAsync([new ModuleSourceFixture("clock", RuntimeHostFixture.createNotificationPart())]));
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const postAsync = async (id: string, title: string): Promise<NotificationReference> => {
        const post = new NotificationPost(QualifiedName.parse("clock.alarm"), "morning", title, null, NotificationSeverity.Info, null, [], null);
        connection.sendMessages(new Request(id, ShellMethods.postNotification, post.toJson()));
        return NotificationReference.fromJson((await EventAndResponseFixture.readAsync(connection)).response.payload);
      };

      const first = await postAsync("main:1", "Wake up");
      const second = await postAsync("main:2", "Wake up now");
      const late = await RuntimeHostFixture.callAsync(connection, "main:3", ShellMethods.dismissNotification, first.toJson());
      const kept = await RuntimeHostFixture.callAsync(connection, "main:4", ShellMethods.notifications, new NotificationsQuery("laptop").toJson());
      connection.sendMessages(new Request("main:5", ShellMethods.dismissNotification, second.toJson()));
      const dismissed = await EventAndResponseFixture.readAsync(connection);
      host.requestStop("test");
      await host.waitForStopAsync();

      const sequences = NotificationState.fromJson(kept.payload).notifications.filter(t => t.id === second.id).map(t => t.sequence);
      const left = NotificationBroadcast.fromJson(dismissed.event.payload).notifications.filter(t => t.id === second.id);
      Assert.areEqual(`true|true|null|${String(second.sequence)}|null|0`, [first.id === second.id, Number(first.sequence) < Number(second.sequence), String(late.payload), sequences.join(), String(dismissed.response.payload), left.length].join("|"));
    });
  }
}
