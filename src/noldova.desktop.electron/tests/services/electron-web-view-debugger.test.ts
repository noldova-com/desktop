/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate as waitForTurn } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { ElectronWebViewDebugger } from "../../src/services/electron-web-view-debugger.js";
import { FakeWebViewDebugger } from "../fixtures/fake-web-view-debugger.fixture.js";

@TestClass
export class ElectronWebViewDebuggerTests {
  private static readonly METHOD: string = "Page.enable";

  private readonly engine: FakeWebViewDebugger = new FakeWebViewDebugger();
  private readonly heard: string[] = [];

  @TestMethod
  public async sendCommand_PageEnds_FailsOneTurnLater(): Promise<void> {
    const reply = Promise.withResolvers<unknown>();
    const debuggee = this.attach(false);
    this.engine.replies.set(ElectronWebViewDebuggerTests.METHOD, () => reply.promise);
    const sent = debuggee.sendCommand(ElectronWebViewDebuggerTests.METHOD, {}).catch((error: unknown) => this.heard.push(String(error)));

    this.engine.lose();
    reply.reject(new Error("target closed"));
    await new Promise<void>(resolve => process.nextTick(resolve));
    Assert.areEqual(0, this.heard.length);

    await sent;
    Assert.areEqual("target closed,Error: target closed", this.heard.join());
  }

  @TestMethod
  public async sendCommand_PageRefuses_FailsAtOnce(): Promise<void> {
    const debuggee = this.attach(false);
    this.engine.replies.set(ElectronWebViewDebuggerTests.METHOD, () => Promise.reject(new Error("refused")));
    void debuggee.sendCommand(ElectronWebViewDebuggerTests.METHOD, {}).catch((error: unknown) => this.heard.push(String(error)));

    await new Promise<void>(resolve => process.nextTick(resolve));

    Assert.areEqual("Error: refused", this.heard.join());
  }

  @TestMethod
  public async sendCommand_PageAnswers_ReturnsAnswer(): Promise<void> {
    const debuggee = this.attach(false);
    this.engine.replies.set(ElectronWebViewDebuggerTests.METHOD, (_params, sessionId) => Promise.resolve(sessionId));

    Assert.areEqual("frame", await debuggee.sendCommand(ElectronWebViewDebuggerTests.METHOD, {}, "frame"));
  }

  @TestMethod
  @TestData(false, 0)
  @TestData(true, 1)
  public async on_EngineDetaches_TellsViewOneTurnLaterAndPopUpAtOnce(isPopUp: boolean, atOnce: number): Promise<void> {
    this.attach(isPopUp);

    this.engine.lose();
    Assert.areEqual(atOnce, this.heard.length);

    await waitForTurn();
    Assert.areEqual("target closed", this.heard.join());
  }

  @TestMethod
  public async detach_Attached_TellsAtOnceAndOnce(): Promise<void> {
    const debuggee = this.attach(false);

    debuggee.detach();
    Assert.areEqual("target closed", this.heard.join());
    Assert.isFalse(debuggee.isAttached());

    await waitForTurn();
    Assert.areEqual(1, this.heard.length);
  }

  @TestMethod
  public on_PageSends_TellsAtOnce(): void {
    const debuggee = this.attach(false);
    debuggee.on("message", (_event, method, _params, sessionId) => this.heard.push(`${method} ${sessionId}`));

    this.engine.receive("Page.loadEventFired", {}, "frame");

    Assert.areEqual("Page.loadEventFired frame", this.heard.join());
  }

  private attach(isPopUp: boolean): ElectronWebViewDebugger {
    const debuggee = new ElectronWebViewDebugger(this.engine, isPopUp);
    debuggee.on("detach", (_event, reason) => this.heard.push(reason));
    debuggee.attach("1.3");
    return debuggee;
  }
}
