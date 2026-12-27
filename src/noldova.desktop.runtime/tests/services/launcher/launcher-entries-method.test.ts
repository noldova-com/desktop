/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { CommandRun, LauncherEntry, QualifiedName, Request, ShellMethods, StopPolicy, StopRequest } from "@noldova/desktop.protocol";
import { RuntimeBuild } from "@noldova/desktop.runtime";

import { RuntimeHostFixture } from "../../fixtures/runtime-host.fixture.js";

@TestClass
export class LauncherEntriesMethodTests {
  @TestMethod
  public listsAndPublishesTheModulesEntries(): Promise<void> {
    return RuntimeHostFixture.runAsync(async fixture => {
      const host = await fixture.startAsync();
      const { connection } = await fixture.handshakeAsync("cli", RuntimeBuild.identity);
      const report = "{\"entries\":[{\"name\":\"notes.new\",\"title\":\"New note\",\"open\":{\"name\":\"notes.open\",\"arguments\":null}}],\"sequence\":1}";

      connection.sendMessages(new Request("cli:1", ShellMethods.launcherEntries, null));
      const empty = await connection.readTextAsync();
      host.launcherEntries.set("notes", [new LauncherEntry(QualifiedName.parse("notes.new"), "New note", new CommandRun(QualifiedName.parse("notes.open"), null))]);
      const changed = await connection.readTextAsync();
      connection.sendMessages(new Request("cli:2", ShellMethods.launcherEntries, null));
      const listed = await connection.readTextAsync();
      connection.sendMessages(new Request("cli:3", ShellMethods.stop, new StopRequest(StopPolicy.IfIdle).toJson()));

      Assert.areEqual("{\"kind\":\"Response\",\"id\":\"cli:1\",\"payload\":{\"entries\":[],\"sequence\":0}}", empty);
      Assert.areEqual(`{"kind":"Event","name":"desktop.launcherEntries","payload":${report}}`, changed);
      Assert.areEqual(`{"kind":"Response","id":"cli:2","payload":${report}}`, listed);
      Assert.areEqual("request", await host.waitForStopAsync());
    });
  }
}
