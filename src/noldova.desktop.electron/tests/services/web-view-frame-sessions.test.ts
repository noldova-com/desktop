/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate as yieldTurn } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewPrivacy, WebViewThirdPartyCookies } from "@noldova/desktop.protocol";

import { WebViewFrameSessions } from "../../src/services/web-view-frame-sessions.js";
import { WebViewPrintGuard } from "../../src/services/web-view-print-guard.js";
import { WebViewPrivacyGuard } from "../../src/services/web-view-privacy-guard.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewFrameSessionsTests {
  private static readonly PAGE: string = "https://example.com/";
  private static readonly ADD: string = "Page.addScriptToEvaluateOnNewDocument";
  private static readonly DISABLE: string = "Emulation.setScriptExecutionDisabled";
  private static readonly RUN: string = "Runtime.runIfWaitingForDebugger";

  private readonly clock: FakeClock = new FakeClock();
  private readonly logs: string[] = [];
  private readonly guest: FakeWebViewContents = new FakeWebViewContents(5);
  private readonly privacyGuard: WebViewPrivacyGuard = new WebViewPrivacyGuard("1", () => new WebViewPrivacy(WebViewThirdPartyCookies.Block, undefined, undefined, true),
    (t, signal) => this.clock.waitAsync(t, signal), t => this.logs.push(t));
  private readonly printGuard: WebViewPrintGuard = new WebViewPrintGuard("1", "key-1", (t, signal) => this.clock.waitAsync(t, signal), t => this.logs.push(t));
  private readonly sessions: WebViewFrameSessions = new WebViewFrameSessions("1", this.privacyGuard, this.printGuard, t => this.logs.push(t));

  public constructor() {
    this.guest.debugger.replies.set(WebViewFrameSessionsTests.ADD, () => Promise.resolve({ identifier: "1" }));
  }

  @TestMethod
  public async setsUpAFrameBeforeItRunsWithThePrivacySettingsOnlyWhenTheyAreOn(): Promise<void> {
    this.printGuard.start(this.guest);
    this.sessions.receive(this.guest, "Page.loadEventFired", {}, WebViewFrameSessionsTests.PAGE);

    const plain = await this.attachAsync("a");
    await this.privacyGuard.prepareAsync(this.guest, WebViewFrameSessionsTests.PAGE, false);
    this.guest.show(WebViewFrameSessionsTests.PAGE);
    this.privacyGuard.noteNavigation(this.guest);
    const guarded = await this.attachAsync("b");

    const { ADD, RUN } = WebViewFrameSessionsTests;
    Assert.areEqual(`Page.enable,Target.setAutoAttach,${ADD},${ADD},${RUN}`, plain);
    Assert.areEqual(`Page.enable,Target.setAutoAttach,Network.enable,Network.setCookieControls,${ADD},${ADD},${ADD},${RUN}`, guarded);
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  public async tellsNoFrameThatHasGoneOfAnAgent(): Promise<void> {
    this.printGuard.start(this.guest);
    await this.attachAsync("a");
    await this.attachAsync("b");

    this.sessions.receive(this.guest, "Target.detachedFromTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE);
    await this.printGuard.setControlledAsync(true);

    Assert.areEqual(`b ${WebViewFrameSessionsTests.ADD},b Page.removeScriptToEvaluateOnNewDocument`, this.guest.debugger.framed.join(","));
  }

  @TestMethod
  public async logsAFrameItCantStartUnlessItHasGone(): Promise<void> {
    this.printGuard.start(this.guest);
    for (const failure of ["Session with given id not found.", "refused"]) {
      this.guest.debugger.replies.set(WebViewFrameSessionsTests.RUN, () => Promise.reject(new Error(failure)));
      await this.attachAsync("c");
      await yieldTurn();
    }

    Assert.areEqual("Web view 1 loads a frame without its settings: Error: refused", this.logs.join("|"));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async letsAFrameWithoutItsPrintRuleLoadWithItsScriptsInAPersonsTabAndGivesNoAgentThatTab(isRefused: boolean): Promise<void> {
    const { ADD, DISABLE, RUN } = WebViewFrameSessionsTests;
    this.printGuard.start(this.guest);
    await yieldTurn();
    this.guest.debugger.replies.set(ADD, () => isRefused ? Promise.reject(new Error("refused")) : new Promise(() => undefined));
    this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE);
    await Condition.waitAsync(() => this.guest.debugger.framed.filter(t => t === `a ${ADD}`).length === 2);
    this.clock.advance(2000);
    await Condition.waitAsync(() => this.guest.debugger.framed.includes(`a ${RUN}`));
    this.guest.debugger.replies.set(ADD, () => Promise.resolve({ identifier: "2" }));

    const asked = this.printGuard.setControlledAsync(true);
    this.clock.advance(2000);
    const isHeld = await asked;

    Assert.isFalse(this.guest.debugger.framed.includes(`a ${DISABLE}`));
    Assert.isTrue(this.logs.includes("Web view 1 loads a frame with its scripts but without its print rule: the engine has not confirmed it"));
    Assert.isFalse(isHeld);
  }

  @TestMethod
  public async givesNoAgentAPersonsTabWhoseFrameLoadedWithoutItsRuleEvenOnceTheLateRepliesArriveUntilTheFrameIsGone(): Promise<void> {
    const { ADD, RUN } = WebViewFrameSessionsTests;
    const late: (() => void)[] = [];
    this.printGuard.start(this.guest);
    await yieldTurn();
    this.guest.debugger.replies.set(ADD, () => new Promise(resolve => late.push(() => resolve({ identifier: "1" }))));
    this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE);
    await Condition.waitAsync(() => this.guest.debugger.framed.filter(t => t === `a ${ADD}`).length === 2);
    this.clock.advance(2000);
    await Condition.waitAsync(() => this.guest.debugger.framed.includes(`a ${RUN}`));
    this.guest.debugger.replies.set(ADD, () => Promise.resolve({ identifier: "2" }));
    for (const reply of late)
      reply();
    await yieldTurn();

    const isHeldWithTheFrame = await this.printGuard.setControlledAsync(true);
    this.sessions.receive(this.guest, "Target.detachedFromTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE);
    this.printGuard.keepFromAgents("a");
    const isHeldWithoutIt = await this.printGuard.setControlledAsync(true);

    Assert.isFalse(isHeldWithTheFrame);
    Assert.isTrue(isHeldWithoutIt);
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async letsAFrameWithoutItsPrintRuleLoadOnlyWithoutItsScriptsInATabAnAgentActsInAndLeavesItOutOfTheAgentsWay(isRefused: boolean): Promise<void> {
    const { ADD, DISABLE, RUN } = WebViewFrameSessionsTests;
    this.printGuard.start(this.guest);
    Assert.isTrue(await this.printGuard.setControlledAsync(true));
    this.guest.debugger.replies.set(ADD, () => isRefused ? Promise.reject(new Error("refused")) : new Promise(() => undefined));
    this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE);
    await Condition.waitAsync(() => this.guest.debugger.framed.filter(t => t === `a ${ADD}`).length === 2);
    this.clock.advance(2000);
    await Condition.waitAsync(() => this.guest.debugger.framed.includes(`a ${RUN}`));
    this.guest.debugger.replies.set(ADD, () => Promise.resolve({ identifier: "2" }));

    const isHeld = await this.printGuard.setControlledAsync(true);

    Assert.areEqual(`a ${DISABLE},a ${RUN}`, this.guest.debugger.framed.slice(-2).join(","));
    Assert.areEqual(JSON.stringify({ value: true }), JSON.stringify(this.guest.debugger.sent.find(t => t.method === DISABLE)?.params));
    Assert.areEqual("Web view 1 loads a frame without its scripts: the engine has not confirmed the print rule", this.logs.at(-1));
    Assert.isTrue(isHeld);
  }

  @TestMethod
  public async keepsAFrameWaitingWhenTheEngineRefusesToTurnItsScriptsOffToo(): Promise<void> {
    const { ADD, DISABLE, RUN } = WebViewFrameSessionsTests;
    this.printGuard.start(this.guest);
    await yieldTurn();
    Assert.isTrue(await this.printGuard.setControlledAsync(true));
    for (const method of [ADD, DISABLE])
      this.guest.debugger.replies.set(method, () => Promise.reject(new Error("refused")));

    this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE);
    await Condition.waitAsync(() => this.logs.some(t => t.startsWith("Web view 1 loads a frame")));

    Assert.areEqual("Web view 1 loads a frame without its settings: Error: refused", this.logs.at(-1));
    Assert.isFalse(this.guest.debugger.framed.includes(`a ${RUN}`));
  }

  private async attachAsync(session: string): Promise<string> {
    this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: session }, WebViewFrameSessionsTests.PAGE);
    Assert.areEqual(0, this.guest.debugger.framed.length);
    await Condition.waitAsync(() => this.guest.debugger.framed.includes(`${session} ${WebViewFrameSessionsTests.RUN}`));
    return this.guest.debugger.framed.splice(0).map(t => t.slice(session.length + 1)).join(",");
  }
}
