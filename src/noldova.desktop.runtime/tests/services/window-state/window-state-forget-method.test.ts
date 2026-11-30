/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */


import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { Request, ShellMethods, WindowStateKey, WindowStateWrite } from "@noldova/desktop.protocol";
import { RuntimeBuild } from "@noldova/desktop.runtime";

import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";

@TestClass
export class WindowStateForgetMethodTests {
  @TestMethod
  public forgetsOnlyTheNamedWindowsBoundsAndLayoutAndRefusesAKeyWithoutAWindow(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      await fixture.startAsync();
      const { connection } = await fixture.handshakeAsync("main", RuntimeBuild.identity);
      const main = new WindowStateKey("device-1", "main");
      const second = new WindowStateKey("device-1", "window-2");

      connection.sendMessages(
        new Request("main:1", ShellMethods.writeWindowBounds, new WindowStateWrite(main, { width: 1000 }).toJson()),
        new Request("main:2", ShellMethods.writeWindowBounds, new WindowStateWrite(second, { width: 900 }).toJson()),
        new Request("main:3", ShellMethods.writeWindowLayout, new WindowStateWrite(second, { version: 1 }).toJson()),
        new Request("main:4", ShellMethods.forgetWindowState, second.toJson()),
        new Request("main:5", ShellMethods.readWindowBounds, second.toJson()),
        new Request("main:6", ShellMethods.readWindowLayout, second.toJson()),
        new Request("main:7", ShellMethods.readWindowBounds, main.toJson()),
        new Request("main:8", ShellMethods.forgetWindowState, { device: "device-1" }));
      const responses = await RuntimeHostFixture.readResponsesAsync(connection, 8);

      Assert.areEqual("{\"value\":null}|{\"value\":null}|{\"value\":{\"width\":1000}}",
        ["main:5", "main:6", "main:7"].map(t => JSON.stringify(responses.get(t)?.payload)).join("|"));
      Assert.areEqual("InvalidParams", responses.get("main:8")?.failure?.code);
      Assert.isFalse(["main:1", "main:2", "main:3", "main:4"].some(t => responses.get(t)?.hasFailed === true));
    });
  }
}
