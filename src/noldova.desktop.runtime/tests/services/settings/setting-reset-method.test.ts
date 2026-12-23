/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { FailureCode, QualifiedName, Request, SettingKey, SettingValue, ShellMethods } from "@noldova/desktop.protocol";
import { RuntimeBuild } from "@noldova/desktop.runtime";

import { HeldWriterFixture } from "../../fixtures/held-writer.fixture.js";
import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";

@TestClass
export class SettingResetMethodTests {
  @TestMethod
  public answersTheFailureOfASaveThatFailsAndPublishesTheValueThatIsBack(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      using held = new HeldWriterFixture();
      await fixture.startAsync(30_000, await fixture.writeModulesAsync([]));
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const mode = new SettingKey(QualifiedName.parse("desktop.mode"));
      await RuntimeHostFixture.callAsync(connection, "main:1", ShellMethods.setSetting, new SettingValue(mode, "Light").toJson());
      held.fail();

      connection.sendMessages(new Request("main:2", ShellMethods.resetSetting, mode.toJson()));
      const { responses, events } = await RuntimeHostFixture.readMessagesAsync(connection, 5);
      const owed = fixture.host.notifications.list.notifications.map(t => `${t.post.kind.text}: ${String(t.post.text)}`).join("|");
      held.recover();
      await RuntimeHostFixture.callAsync(connection, "main:3", ShellMethods.resetSetting, mode.toJson());

      const failure = responses.get("main:2")?.failure;
      Assert.areEqual(FailureCode.Internal, failure?.code);
      Assert.isTrue(failure?.message.includes("desktop.mode") === true && failure.message.includes(HeldWriterFixture.REASON), failure?.message);
      Assert.areEqual("{\"name\":\"desktop.mode\",\"value\":\"Light\",\"isSet\":true}", JSON.stringify(events.at(-2)?.payload));
      Assert.areEqual("desktop.settingsChanged,desktop.settingsChanged,desktop.settingsChanged,desktop.notifications", events.map(t => t.name.text).join(","));
      Assert.areEqual("desktop.settingNotSaved: Back to the last saved value: Mode (Appearance).", owed);
      Assert.areEqual(0, fixture.host.notifications.list.notifications.length);
    });
  }

  @TestMethod
  public resetsASettingToItsDefaultAndPublishesTheChangeButRefusesADeviceSettingWithoutItsDevice(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await fixture.startAsync(30_000, await fixture.writeModulesAsync([]));
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const mode = new SettingKey(QualifiedName.parse("desktop.mode"));

      connection.sendMessages(
        new Request("main:1", ShellMethods.setSetting, new SettingValue(mode, "Dark").toJson()),
        new Request("main:2", ShellMethods.resetSetting, mode.toJson()),
        new Request("main:3", ShellMethods.resetSetting, new SettingKey(QualifiedName.parse("desktop.doNotDisturb")).toJson()));
      const { responses, events } = await RuntimeHostFixture.readMessagesAsync(connection, 5);

      Assert.isTrue(["main:1", "main:2"].every(t => responses.get(t)?.hasFailed === false));
      Assert.areEqual("InvalidParams", responses.get("main:3")?.failure?.code);
      Assert.areEqual("{\"name\":\"desktop.mode\",\"value\":\"System\",\"isSet\":false}", JSON.stringify(events.at(-1)?.payload));
      Assert.areEqual("desktop.settingsChanged,desktop.settingsChanged", events.map(t => t.name.text).join(","));
    });
  }
}
