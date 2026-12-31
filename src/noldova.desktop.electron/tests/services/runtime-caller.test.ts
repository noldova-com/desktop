/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { PreShellData, Response, ShellMethods } from "@noldova/desktop.protocol";
import { CallUnansweredException, ConnectionClosedException, PreShellDataFoundException } from "@noldova/desktop.runtime";
import type { IIpcEvent } from "@noldova/desktop.electron";

import { RuntimeCaller } from "../../src/services/runtime-caller.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeRuntimeConnection } from "../fixtures/fake-runtime-connection.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";

@TestClass
export class RuntimeCallerTests {
  @TestMethod
  public async answersDisconnectedWithoutARuntimeOrAfterItsConnectionEndsAndPassesOnDefects(): Promise<void> {
    const refused = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(new PreShellDataFoundException(new PreShellData("/data/old"))));
    const connection = new FakeRuntimeConnection();
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection));
    const event = MainProcessStartFixture.trustedEvent("linux");
    await Condition.waitAsync(() => connection.calls.length > 0);

    const unconnected = await RuntimeCallerTests.requestAsync(refused, event, "notes.open", null);
    connection.rejection = new CallUnansweredException("notes.open");
    const late = await RuntimeCallerTests.requestAsync(electron, event, "notes.open", null);
    connection.isClosed = true;
    connection.rejection = new ConnectionClosedException();
    const closed = await RuntimeCallerTests.requestAsync(electron, event, "notes.open", null);
    connection.rejection = undefined;
    connection.deferred.set("notes.open", () => Promise.reject(new TypeError("A defect.")));

    await Assert.throwsAsync(() => RuntimeCallerTests.requestAsync(electron, event, "notes.open", null), TypeError);
    Assert.areEqual(JSON.stringify({ code: "Disconnected", message: "Noldova Desktop Sample is not connected to its runtime." }), JSON.stringify(unconnected.failure?.toJson()));
    Assert.areEqual(JSON.stringify({ code: "Unavailable", message: "The runtime did not answer notes.open in time." }), JSON.stringify(late.failure?.toJson()));
    Assert.areEqual(JSON.stringify({ code: "Disconnected", message: "The connection to the runtime is closed." }), JSON.stringify(closed.failure?.toJson()));
  }

  @TestMethod
  public async staysWithTheConnectionItHasAndTakesTheNextOneOnlyWhenItHasNone(): Promise<void> {
    const [first, second] = [new FakeRuntimeConnection(), new FakeRuntimeConnection()];
    let connection: FakeRuntimeConnection | null = null;
    const caller = new RuntimeCaller(() => connection);
    const unconnected = caller.pinnedIfConnected();
    connection = first;
    const connected = caller.pinnedIfConnected();
    connection = second;

    const wasConnected = caller.isConnected;
    second.close();
    Assert.areEqual("true,false,false", [wasConnected, caller.isConnected, new RuntimeCaller(() => null).isConnected].join(","));

    await unconnected.callAsync(ShellMethods.secretAnswered, null);
    await connected.callAsync(ShellMethods.secretAnswered, null);

    Assert.areEqual("desktop.secretAnswered desktop.secretAnswered", [first.calls.join(","), second.calls.join(",")].join(" "));
  }

  @TestMethod
  public async waitsForTheUnansweredChangesOfSettingsOnlyAndNoLongerThanItsLimit(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const change = Promise.withResolvers<Response>();
    const reset = Promise.withResolvers<Response>();
    connection.deferred.set("desktop.setSetting", () => change.promise);
    connection.deferred.set("desktop.resetSetting", () => reset.promise);
    connection.deferred.set("desktop.runCommand", () => new Promise<Response>(() => undefined));
    const caller = new RuntimeCaller(() => connection);
    const order: string[] = [];
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      void caller.callAsync(ShellMethods.runCommand, null);
      await caller.settingsAnsweredAsync(5000);

      const changed = caller.callAsync(ShellMethods.setSetting, null).then(() => order.push("changed"));
      const refused = Assert.throwsAsync(() => caller.callAsync(ShellMethods.resetSetting, null), TypeError);
      const limited = caller.settingsAnsweredAsync(5000).then(() => order.push("limit"));
      mock.timers.tick(5000);
      await limited;
      const answered = caller.settingsAnsweredAsync(5000).then(() => order.push("answered"));
      change.resolve(Response.success("r", null));
      await changed;
      order.push("refused");
      reset.reject(new TypeError("A defect."));
      await Promise.all([refused, answered]);
      await caller.settingsAnsweredAsync(5000);
    }
    finally {
      mock.timers.reset();
    }

    Assert.areEqual("limit,changed,refused,answered", order.join(","));
  }

  private static async requestAsync(electron: FakeElectron, event: IIpcEvent, method: unknown, payload: unknown, page?: string): Promise<Response> {
    return Response.fromJson(await electron.ipcMain.invoke("desktop:request", event, method, payload, page));
  }
}
