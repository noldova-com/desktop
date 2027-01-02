/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { ModuleStatusList, QualifiedName, SettingKey, SettingValue, ShellMethods } from "@noldova/desktop.protocol";
import { RuntimeBuild } from "@noldova/desktop.runtime";

import { ModuleSourceFixture } from "../../fixtures/module-source.fixture.js";
import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";

@TestClass
export class SwitchesHandledMethodTests {
  @TestMethod
  public answersOnceEverySwitchMadeSoFarIsHandled(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const file = await fixture.writeModulesAsync([new ModuleSourceFixture("notes", RuntimeHostFixture.PART)], [], ["notes"]);
      const host = await fixture.startAsync(30_000, file);
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const states: string[] = [];

      for (const [index, isOn] of [true, false, true].entries()) {
        await RuntimeHostFixture.callAsync(connection, `main:${index}1`, ShellMethods.setSetting, new SettingValue(new SettingKey(QualifiedName.parse("notes.enabled")), isOn).toJson());
        const answer = await RuntimeHostFixture.callAsync(connection, `main:${index}2`, ShellMethods.switchesHandled, null);
        const modules = ModuleStatusList.fromJson(host.modules.report.toJson()).modules;
        states.push(`${JSON.stringify(answer.payload)} ${modules.map(t => t.state).join(",")}`);
      }
      host.requestStop("test");
      await host.waitForStopAsync();

      Assert.areEqual("null Active|null Off|null Active", states.join("|"));
    });
  }
}
