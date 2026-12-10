/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { Failure, FailureCode, Response } from "@noldova/desktop.protocol";

import { KeepAwakeController } from "../../src/services/keep-awake-controller.js";
import { RuntimeCaller } from "../../src/services/runtime-caller.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { FakePowerSaveHost } from "../fixtures/fake-power-save-host.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { TrayFixture } from "../fixtures/tray.fixture.js";

@TestClass
export class KeepAwakeControllerTests {
  private static readonly NOT_READ: string = "The runtime's asks to keep the computer awake could not be read, so the block waits for their next change: ";

  @TestMethod
  public async holdsTheBlockFromTheFirstAskAndStopsItWithTheLast(): Promise<void> {
    const fixture = new TrayFixture("win32");
    await fixture.startAsync();

    fixture.send("awake", { descriptions: ["Replying"], sequence: 1 });
    fixture.send("awake", { descriptions: ["Replying", "Syncing"], sequence: 2 });
    fixture.send("awake", { descriptions: ["Syncing"], sequence: 3 });
    const held = fixture.electron.powerSaveBlocker.steps.join(",");
    fixture.send("awake", { descriptions: [], sequence: 4 });
    fixture.send("awake", { descriptions: ["Replying"], sequence: 5 });

    Assert.areEqual("start prevent-app-suspension 1", held);
    Assert.areEqual("start prevent-app-suspension 1,stop 1,start prevent-app-suspension 2", fixture.electron.powerSaveBlocker.steps.join(","));
  }

  @TestMethod
  public async readsTheOpenAsksOnceTheRuntimeIsReady(): Promise<void> {
    const fixture = new TrayFixture("win32");
    fixture.connection.answers.set("desktop.awake", Response.success("r", { descriptions: ["Replying"], sequence: 3 }));

    await fixture.startAsync();
    await Condition.waitAsync(() => fixture.electron.powerSaveBlocker.steps.length > 0);
    fixture.send("awake", { descriptions: [], sequence: 2 });

    Assert.areEqual("start prevent-app-suspension 1", fixture.electron.powerSaveBlocker.steps.join(","));
    Assert.areEqual(0, MainProcessStartFixture.readErrors(fixture.process, KeepAwakeControllerTests.NOT_READ).length);
  }

  @TestMethod
  public async ignoresAnAnswerOlderThanAChangeAndStopsTheBlockWhenTheRuntimeGoesAway(): Promise<void> {
    const fixture = new TrayFixture("win32");
    const late = Promise.withResolvers<Response>();
    fixture.connection.deferred.set("desktop.awake", () => late.promise);
    await fixture.startAsync();

    fixture.send("awake", { descriptions: ["Replying"], sequence: 2 });
    late.resolve(Response.success("r", { descriptions: [], sequence: 1 }));
    await setImmediate();
    const kept = fixture.electron.powerSaveBlocker.steps.join(",");
    fixture.launcher.listener?.onDisconnected(null);

    Assert.areEqual("start prevent-app-suspension 1", kept);
    Assert.areEqual("start prevent-app-suspension 1,stop 1", fixture.electron.powerSaveBlocker.steps.join(","));
  }

  @TestMethod
  public takesTheNextRuntimesAsksFromItsOwnFirstSequenceOnceTheRuntimeWentAway(): void {
    const host = new FakePowerSaveHost();
    const logged: string[] = [];
    const controller = new KeepAwakeController(host, new RuntimeCaller(() => null), t => logged.push(t));
    controller.receive({ descriptions: ["Replying"], sequence: 5 });
    controller.disconnect();

    controller.receive({ descriptions: ["Replying"], sequence: 1 });
    const held = host.steps.join(",");
    controller.receive({ descriptions: [], sequence: 2 });

    Assert.areEqual("start prevent-app-suspension 1,stop 1,start prevent-app-suspension 2", held);
    Assert.areEqual("start prevent-app-suspension 1,stop 1,start prevent-app-suspension 2,stop 2", host.steps.join(","));
    Assert.areEqual(0, logged.length);
  }

  @TestMethod
  public async dropsAnAnswerThatComesAfterTheRuntimeWentAway(): Promise<void> {
    const fixture = new TrayFixture("win32");
    const late = Promise.withResolvers<Response>();
    fixture.connection.deferred.set("desktop.awake", () => late.promise);
    await fixture.startAsync();

    fixture.launcher.listener?.onDisconnected(null);
    late.resolve(Response.success("r", { descriptions: ["Replying"], sequence: 1 }));
    await setImmediate();

    Assert.areEqual(String.empty, fixture.electron.powerSaveBlocker.steps.join(","));
  }

  @TestMethod
  public async stopsTheBlockWhenTheAppQuits(): Promise<void> {
    const fixture = new TrayFixture("win32");
    await fixture.startAsync();
    fixture.send("awake", { descriptions: ["Replying"], sequence: 1 });

    fixture.electron.app.emit("will-quit");

    Assert.areEqual("start prevent-app-suspension 1,stop 1", fixture.electron.powerSaveBlocker.steps.join(","));
  }

  @TestMethod
  public async logsAnAnswerOrChangeItCannotReadAndKeepsTheBlockItHad(): Promise<void> {
    const fixture = new TrayFixture("win32");
    fixture.connection.answers.set("desktop.awake", Response.failure("r", new Failure(FailureCode.Unavailable, "The runtime is stopping.")));
    await fixture.startAsync();
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(fixture.process, KeepAwakeControllerTests.NOT_READ).length > 0);
    fixture.send("awake", { descriptions: ["Replying"], sequence: 1 });

    fixture.send("awake", { descriptions: "Replying", sequence: 2 });

    Assert.areEqual("start prevent-app-suspension 1", fixture.electron.powerSaveBlocker.steps.join(","));
    Assert.areEqual(2, MainProcessStartFixture.readErrors(fixture.process, KeepAwakeControllerTests.NOT_READ).length);
    Assert.areEqual(`${KeepAwakeControllerTests.NOT_READ}The runtime is stopping.`, MainProcessStartFixture.readErrors(fixture.process, KeepAwakeControllerTests.NOT_READ)[0]);
  }
}
