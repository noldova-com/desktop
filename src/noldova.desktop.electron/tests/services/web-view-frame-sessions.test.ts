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
import { FocusPathFixture } from "../fixtures/focus-path.fixture.js";

@TestClass
export class WebViewFrameSessionsTests {
  private static readonly PAGE: string = "https://example.com/";
  private static readonly ADD: string = "Page.addScriptToEvaluateOnNewDocument";
  private static readonly CHOOSERS: string = "Page.setInterceptFileChooserDialog";
  private static readonly DISABLE: string = "Emulation.setScriptExecutionDisabled";
  private static readonly RUN: string = "Runtime.runIfWaitingForDebugger";

  private readonly clock: FakeClock = new FakeClock();
  private readonly logs: string[] = [];
  private readonly guest: FakeWebViewContents = new FakeWebViewContents(5);
  private readonly privacyGuard: WebViewPrivacyGuard = new WebViewPrivacyGuard("1", () => new WebViewPrivacy(WebViewThirdPartyCookies.Block, undefined, undefined, true),
    (t, signal) => this.clock.waitAsync(t, signal), t => this.logs.push(t));
  private readonly printGuard: WebViewPrintGuard = new WebViewPrintGuard("1", "key-1", (t, signal) => this.clock.waitAsync(t, signal), t => this.logs.push(t), true);
  private readonly sessions: WebViewFrameSessions = new WebViewFrameSessions("1", this.privacyGuard, this.printGuard, t => this.logs.push(t));

  public constructor() {
    this.guest.debugger.replies.set(WebViewFrameSessionsTests.ADD, () => Promise.resolve({ identifier: "1" }));
  }

  @TestMethod
  public async setsUpAFrameBeforeItRunsWithThePrivacySettingsOnlyWhenTheyAreOn(): Promise<void> {
    this.printGuard.start(this.guest);
    this.sessions.receive(this.guest, "Page.loadEventFired", {}, WebViewFrameSessionsTests.PAGE, String.empty);

    const plain = await this.attachAsync("a");
    await this.privacyGuard.prepareAsync(this.guest, WebViewFrameSessionsTests.PAGE, false);
    this.guest.show(WebViewFrameSessionsTests.PAGE);
    this.privacyGuard.noteNavigation(this.guest);
    const guarded = await this.attachAsync("b");

    const { ADD, CHOOSERS, RUN } = WebViewFrameSessionsTests;
    Assert.areEqual(`Page.enable,Runtime.addBinding,Target.setAutoAttach,${ADD},${CHOOSERS},${ADD},${ADD},Runtime.addBinding,${ADD},${RUN}`, plain);
    Assert.areEqual(`Page.enable,Runtime.addBinding,Target.setAutoAttach,Network.enable,Network.setCookieControls,${ADD},${ADD},${CHOOSERS},${ADD},${ADD},Runtime.addBinding,${ADD},${RUN}`, guarded);
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  public async listensForHistoryPressesInAFrameBeforeItRunsWhenItsPaneTakesThem(): Promise<void> {
    const sessions = new WebViewFrameSessions("1", this.privacyGuard, this.printGuard, t => this.logs.push(t), "0");
    this.printGuard.start(this.guest);
    sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE, String.empty);
    await Condition.waitAsync(() => this.guest.debugger.framed.includes(`a ${WebViewFrameSessionsTests.RUN}`));

    const scripts = this.guest.debugger.sent.filter(t => Reflect.get(t.params, "worldName") === "noldova.history");
    Assert.areEqual("1 true", `${scripts.length} ${Reflect.get(scripts[0]?.params ?? {}, "runImmediately")}`);
    Assert.isTrue(this.guest.debugger.methods().lastIndexOf(WebViewFrameSessionsTests.ADD) < this.guest.debugger.methods().indexOf(WebViewFrameSessionsTests.RUN));
  }

  @TestMethod
  public async listensForHistoryPressesInEveryDocumentAPageOrAFrameShowsAndLogsOneItCantHearUnlessItHasGone(): Promise<void> {
    const sessions = new WebViewFrameSessions("1", this.privacyGuard, this.printGuard, t => this.logs.push(t), "0");
    const show = (id: string, session: string): void =>
      sessions.receive(this.guest, "Page.frameNavigated", { frame: { id, url: WebViewFrameSessionsTests.PAGE } }, WebViewFrameSessionsTests.PAGE, session);
    show("frame-1", String.empty);
    show("frame-2", "a");
    this.sessions.receive(this.guest, "Page.frameNavigated", { frame: { id: "frame-3", url: WebViewFrameSessionsTests.PAGE } }, WebViewFrameSessionsTests.PAGE, String.empty);
    const worlds = this.guest.debugger.sent.filter(t => t.method === "Page.createIsolatedWorld" && Reflect.get(t.params, "worldName") === "noldova.history");
    const heard = worlds.map(t => Reflect.get(t.params, "frameId")).join(",");

    for (const reason of ["No frame for given id found", "Session with given id not found.", "Broken"]) {
      this.guest.debugger.replies.set("Page.createIsolatedWorld", params => Reflect.get(params, "worldName") === "noldova.history" ? Promise.reject(new Error(reason)) : Promise.resolve({}));
      show("frame-4", String.empty);
    }
    await Condition.waitAsync(() => this.logs.length > 0);

    Assert.areEqual("frame-1,frame-2", heard);
    Assert.areEqual("Web view 1 doesn't hear whether a page handles the presses for its history: Error: Broken", this.logs.join("|"));
  }

  @TestMethod
  public async setsUpAWorkerAgainBeforeItRunsEachTimeItRestartsUntilItHasGone(): Promise<void> {
    const { PAGE, RUN } = WebViewFrameSessionsTests;
    const restart = (session: string): void => this.sessions.receive(this.guest, "Inspector.targetReloadedAfterCrash", {}, PAGE, session);
    this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: "a", targetInfo: { type: "service_worker" }, waitingForDebugger: true }, PAGE, String.empty);
    await Condition.waitAsync(() => this.guest.debugger.framed.includes(`a ${RUN}`));
    const started = this.guest.debugger.framed.splice(0).join(",");

    restart("a");
    restart("unknown");
    const isLater = this.guest.debugger.framed.length === 0;
    await Condition.waitAsync(() => this.guest.debugger.framed.includes(`a ${RUN}`));
    const restarted = this.guest.debugger.framed.splice(0).join(",");
    this.sessions.receive(this.guest, "Target.detachedFromTarget", { sessionId: "a" }, PAGE, String.empty);
    restart("a");
    await yieldTurn();

    Assert.areEqual(`a Target.setAutoAttach,a Runtime.evaluate,a ${RUN}`, started);
    Assert.areEqual(started, restarted);
    Assert.isTrue(isLater);
    Assert.areEqual(String.empty, this.guest.debugger.framed.join(","));
  }

  @TestMethod
  public async leavesOutServiceWorkersInThePagesOwnWorkersThatAlreadyRunWhenAnAgentTakesIt(): Promise<void> {
    const { PAGE, RUN } = WebViewFrameSessionsTests;
    const attach = (session: string, type: string, parent: string): void =>
      this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: session, targetInfo: { type }, waitingForDebugger: true }, PAGE, parent);
    await this.privacyGuard.attachAsync(this.guest);
    attach("outer", "worker", String.empty);
    attach("inner", "worker", "outer");
    attach("gone", "worker", String.empty);
    attach("service", "service_worker", String.empty);
    await Condition.waitAsync(() => ["outer", "inner", "gone", "service"].every(t => this.guest.debugger.framed.includes(`${t} ${RUN}`)));
    this.sessions.receive(this.guest, "Target.detachedFromTarget", { sessionId: "gone" }, PAGE, String.empty);
    this.guest.debugger.framed.splice(0);

    this.sessions.skipWorkers(true, false);
    const taken = this.guest.debugger.framed.splice(0).join(",");
    this.sessions.skipWorkers(false, false);

    Assert.areEqual("outer Network.enable,outer Network.setBypassServiceWorker,inner Network.enable,inner Network.setBypassServiceWorker", taken);
    Assert.areEqual("outer Network.setBypassServiceWorker,inner Network.setBypassServiceWorker", this.guest.debugger.framed.join(","));
  }

  @TestMethod
  @TestData(true, "Target.setAutoAttach,Runtime.evaluate,Network.enable,Network.setBypassServiceWorker,Runtime.runIfWaitingForDebugger")
  @TestData(false, "Target.setAutoAttach,Runtime.evaluate,Runtime.runIfWaitingForDebugger")
  public async leavesOutServiceWorkersInAWorkerThatStartsWhileAnAgentHasThePageAlsoWhenItTakesItAsTheWorkerStarts(isTaken: boolean, expected: string): Promise<void> {
    const { PAGE, RUN } = WebViewFrameSessionsTests;
    const attach = (session: string, type: string, parent: string): void =>
      this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: session, targetInfo: { type }, waitingForDebugger: true }, PAGE, parent);
    await this.privacyGuard.attachAsync(this.guest);
    this.privacyGuard.setControlled(!isTaken, false, []);
    this.guest.debugger.framed.splice(0);

    attach("outer", "worker", String.empty);
    attach("inner", "worker", "outer");
    attach("service", "service_worker", String.empty);
    this.privacyGuard.setControlled(isTaken, false, []);
    await Condition.waitAsync(() => ["outer", "inner", "service"].every(t => this.guest.debugger.framed.includes(`${t} ${RUN}`)));

    const read = (session: string): string => this.guest.debugger.framed.filter(t => t.startsWith(`${session} `)).map(t => t.slice(session.length + 1)).join(",");
    Assert.areEqual(expected, read("outer"));
    Assert.areEqual(expected, read("inner"));
    Assert.areEqual("Target.setAutoAttach,Runtime.evaluate,Runtime.runIfWaitingForDebugger", read("service"));
  }

  @TestMethod
  public async tellsNoFrameThatHasGoneOfAnAgent(): Promise<void> {
    this.printGuard.start(this.guest);
    await this.attachAsync("a");
    await this.attachAsync("b");

    this.sessions.receive(this.guest, "Target.detachedFromTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE, String.empty);
    await this.printGuard.setControlledAsync(true);

    Assert.areEqual(`b ${WebViewFrameSessionsTests.ADD},b Page.removeScriptToEvaluateOnNewDocument`, this.guest.debugger.framed.join(","));
  }

  @TestMethod
  public async asksNoFrameInsideAPdfViewerWhenAnAgentTakesThePageSinceItGoesWithTheViewer(): Promise<void> {
    const { ADD, PAGE } = WebViewFrameSessionsTests;
    const attach = (session: string, parent: string): void =>
      this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: session }, PAGE, parent);
    const navigate = (session: string, url: string): void => this.sessions.receive(this.guest, "Page.frameNavigated", { frame: { id: session, url } }, PAGE, session);
    this.printGuard.start(this.guest);
    await this.attachAsync("viewer");
    await this.attachAsync("site");
    navigate("viewer", "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html");
    navigate("site", "https://example.net/");
    navigate(String.empty, "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html");
    attach("inner", "viewer");
    attach("below", "site");
    await Condition.waitAsync(() => ["inner", "below"].every(name => this.guest.debugger.framed.filter(t => t === `${name} ${ADD}`).length === 4));
    this.guest.debugger.framed.splice(0);
    this.guest.debugger.replies.set(ADD, () => Promise.resolve({ identifier: "2" }));

    const isHeld = await this.printGuard.setControlledAsync(true);

    Assert.isTrue(isHeld);
    Assert.areEqual("viewer,site,below", this.guest.debugger.framed.filter(t => t.endsWith(ADD)).map(t => t.split(" ")[0]).join(","));
  }

  @TestMethod
  public async asksOnlyPdfViewersForChangesThePersonHasntSavedAndTakesAFailureForNoAnswerUnlessTheFrameHasGone(): Promise<void> {
    const viewer = "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai/index.html";
    const asked: string[] = [];
    let isUnsaved = false;
    let failure = "target closed";
    this.guest.debugger.replies.set("Runtime.evaluate", (params, session) => {
      const isAsked = JSON.stringify(params).includes("noldovaIsUnsaved");
      if (isAsked)
        asked.push(`${session}`);
      return session === "gone" && isAsked ? Promise.reject(new Error(failure)) : Promise.resolve(isAsked ? { result: { value: isUnsaved } } : {});
    });
    this.printGuard.start(this.guest);
    await this.attachAsync("site");

    const isHeldWithout = this.sessions.holdsPdf;
    const without = await this.sessions.hasUnsavedPdfAsync(this.guest);
    await this.attachAsync("gone");
    await this.attachAsync("open");
    for (const session of ["gone", "open"])
      this.sessions.receive(this.guest, "Page.frameNavigated", { frame: { id: session, url: viewer } }, WebViewFrameSessionsTests.PAGE, session);
    const unchanged = await this.sessions.hasUnsavedPdfAsync(this.guest);
    failure = "The script failed.";
    const failed = await this.sessions.hasUnsavedPdfAsync(this.guest);
    failure = "target closed";
    isUnsaved = true;
    const changed = await this.sessions.hasUnsavedPdfAsync(this.guest);

    Assert.areEqual("false,false,true,false,true,true", [isHeldWithout, without, this.sessions.holdsPdf, unchanged, Object.isNull(failed), changed].join(","));
    Assert.areEqual("gone,open,gone,open,gone,open", asked.join(","));
  }

  @TestMethod
  public async findsTheFocusOnlyInAFrameThatIsStillThere(): Promise<void> {
    const attach = (session: string, frame: string): void =>
      this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: session, targetInfo: { type: "iframe", targetId: frame } }, WebViewFrameSessionsTests.PAGE, String.empty);
    const find = async (): Promise<string> => await this.sessions.findFocusedAsync(this.guest, new AbortController().signal) ?? "none";
    FocusPathFixture.install(this.guest.debugger, [{ nodeName: "IFRAME", frameId: "frame-b" }]);
    const before = this.sessions.isEmpty;

    attach("a", "frame-a");
    attach("b", "frame-b");
    const there = await find();
    this.sessions.receive(this.guest, "Target.detachedFromTarget", { sessionId: "b" }, WebViewFrameSessionsTests.PAGE, String.empty);
    const gone = await find();
    const isEmpty = this.sessions.isEmpty;
    this.sessions.reset();

    Assert.areEqual("b none", `${there} ${gone}`);
    Assert.areEqual("true false true", `${before} ${isEmpty} ${this.sessions.isEmpty}`);
  }

  @TestMethod
  public async tellsEverySessionThatIsStillThereWhetherThePageTakesFiles(): Promise<void> {
    this.printGuard.start(this.guest);
    await this.attachAsync("a");
    await this.attachAsync("b");
    this.sessions.receive(this.guest, "Target.detachedFromTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE, String.empty);
    const count = (): number => this.guest.debugger.methods().filter(t => t === "Page.getFrameTree").length;

    this.sessions.takeFiles(this.guest, true);
    Assert.areEqual("2 b Page.getFrameTree", `${count()} ${this.guest.debugger.framed.filter(t => t.endsWith("Page.getFrameTree")).join(",")}`);
    this.sessions.reset();
    this.sessions.takeFiles(this.guest, true);
    this.sessions.takeFiles(null, true);
    this.guest.destroyed = true;
    this.sessions.takeFiles(this.guest, true);

    Assert.areEqual(3, count());
  }

  @TestMethod
  public async logsAPageItCantTellWhetherItTakesFiles(): Promise<void> {
    this.guest.debugger.replies.set("Page.getFrameTree", () => Promise.reject(new Error("refused")));

    this.sessions.takeFiles(this.guest, true);
    await yieldTurn();

    Assert.areEqual(1, this.logs.length);
    Assert.isTrue(this.logs.join("|").endsWith("Error: refused"), this.logs.join("|"));
  }

  @TestMethod
  public async logsAFrameItCantStartUnlessItHasGone(): Promise<void> {
    this.printGuard.start(this.guest);
    for (const failure of ["Session with given id not found.", "refused"]) {
      this.guest.debugger.replies.set(WebViewFrameSessionsTests.RUN, () => Promise.reject(new Error(failure)));
      await this.attachAsync("c");
      await yieldTurn();
    }

    Assert.areEqual("Web view 1 has a frame without one of its settings: Error: refused", this.logs.join("|"));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async letsAFrameWithoutItsPrintRuleLoadWithItsScriptsInAPersonsTabAndGivesNoAgentThatTab(isRefused: boolean): Promise<void> {
    const { ADD, DISABLE, RUN } = WebViewFrameSessionsTests;
    this.printGuard.start(this.guest);
    await yieldTurn();
    this.guest.debugger.replies.set(ADD, () => isRefused ? Promise.reject(new Error("refused")) : new Promise(() => undefined));
    this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE, String.empty);
    await Condition.waitAsync(() => this.guest.debugger.framed.filter(t => t === `a ${ADD}`).length === 4);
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
    this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE, String.empty);
    await Condition.waitAsync(() => this.guest.debugger.framed.filter(t => t === `a ${ADD}`).length === 4);
    this.clock.advance(2000);
    await Condition.waitAsync(() => this.guest.debugger.framed.includes(`a ${RUN}`));
    this.guest.debugger.replies.set(ADD, () => Promise.resolve({ identifier: "2" }));
    for (const reply of late)
      reply();
    await yieldTurn();

    const isHeldWithTheFrame = await this.printGuard.setControlledAsync(true);
    this.sessions.receive(this.guest, "Target.detachedFromTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE, String.empty);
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
    this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE, String.empty);
    await Condition.waitAsync(() => this.guest.debugger.framed.filter(t => t === `a ${ADD}`).length === 4);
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
  @TestData(false, "Page.setInterceptFileChooserDialog", 1)
  @TestData(true, "Page.setInterceptFileChooserDialog", 1)
  @TestData(false, "Page.addScriptToEvaluateOnNewDocument", 1)
  @TestData(true, "Page.addScriptToEvaluateOnNewDocument", 1)
  @TestData(true, "Page.addScriptToEvaluateOnNewDocument,Emulation.setScriptExecutionDisabled", 2)
  @TestData(false, "Page.setInterceptFileChooserDialog,Page.addScriptToEvaluateOnNewDocument", 1)
  @TestData(true, "Page.setInterceptFileChooserDialog,Page.addScriptToEvaluateOnNewDocument,Emulation.setScriptExecutionDisabled", 2)
  @TestData(false, "Page.enable,Runtime.addBinding,Target.setAutoAttach", 0)
  public async letsAFrameGoWithALineInTheLogWhenTheEngineNeverAnswers(isAgents: boolean, held: string, waits: number): Promise<void> {
    const { ADD, CHOOSERS, DISABLE, PAGE, RUN } = WebViewFrameSessionsTests;
    const methods = held.split(",");
    this.printGuard.start(this.guest);
    await this.printGuard.setControlledAsync(isAgents);
    for (const method of methods)
      this.guest.debugger.replies.set(method, () => new Promise(() => undefined));

    this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: "a" }, PAGE, String.empty);
    for (let wait = 0; wait < waits; wait += 1) {
      await Condition.waitAsync(() => this.guest.debugger.framed.includes(`a ${wait === 0 ? CHOOSERS : DISABLE}`) && this.clock.pending > 0);
      Assert.isFalse(this.guest.debugger.framed.includes(`a ${RUN}`));
      this.clock.advance(2000);
    }
    await Condition.waitAsync(() => this.guest.debugger.framed.includes(`a ${RUN}`));

    const told = [CHOOSERS, DISABLE].filter(t => this.logs.includes(`Web view 1 no longer holds a frame for the answer to ${t}: it took longer than 2000 ms`));
    Assert.areEqual([CHOOSERS, DISABLE].filter(t => methods.includes(t)).join(","), told.join(","));
    Assert.areEqual(isAgents && methods.includes(ADD), this.guest.debugger.framed.includes(`a ${DISABLE}`));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  @TestData(false, false)
  @TestData(false, true)
  @TestData(true, false)
  @TestData(true, true)
  public async keepsTheRulesOfAFrameWhoseAnswersComeAfterItWasLetGo(isAgents: boolean, isRefused: boolean): Promise<void> {
    const { CHOOSERS, DISABLE, PAGE, RUN } = WebViewFrameSessionsTests;
    const late = isAgents ? DISABLE : CHOOSERS;
    const answer = Promise.withResolvers<unknown>();
    this.printGuard.start(this.guest);
    await this.printGuard.setControlledAsync(isAgents);
    if (isAgents)
      this.answerPrintRule(true);
    this.guest.debugger.replies.set(late, () => answer.promise);
    this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: "a" }, PAGE, String.empty);
    await Condition.waitAsync(() => this.guest.debugger.framed.includes(`a ${late}`) && this.clock.pending > 0);
    this.clock.advance(2000);
    await Condition.waitAsync(() => this.guest.debugger.framed.includes(`a ${RUN}`));
    const sent = this.guest.debugger.framed.join(",");

    if (isRefused)
      answer.reject(new Error("refused"));
    else
      answer.resolve({});
    await yieldTurn();

    Assert.isTrue(sent.indexOf(`a ${late}`) < sent.indexOf(`a ${RUN}`));
    Assert.areEqual(sent, this.guest.debugger.framed.join(","));
    Assert.areEqual(1, this.guest.debugger.framed.filter(t => t === `a ${late}`).length);
    const told = [`Web view 1 no longer holds a frame for the answer to ${late}: it took longer than 2000 ms`,
      ...isRefused ? [`Web view 1 got a refusal of ${late} for a frame too late to hold it for that: Error: refused`] : []];
    Assert.areEqual(told.join("|"), this.logs.filter(t => !t.startsWith("Web view 1 has a page without its print rule")).join("|"));
  }

  @TestMethod
  public async letsAFrameGoWhenItsSessionWasGoneForTheFileChoosersOnly(): Promise<void> {
    const { CHOOSERS, RUN } = WebViewFrameSessionsTests;
    this.printGuard.start(this.guest);
    this.guest.debugger.replies.set(CHOOSERS, () => Promise.reject(new Error("Session with given id not found.")));

    const sent = await this.attachAsync("a");

    Assert.isTrue(sent.endsWith(`,${RUN}`), sent);
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async saysOfEachCallWhatBecameOfItWhenTheFileChoosersAreRefusedLateWhileTheScriptsAreTurnedOff(isOff: boolean): Promise<void> {
    const { CHOOSERS, DISABLE, RUN } = WebViewFrameSessionsTests;
    const [choosers, scripts] = [Promise.withResolvers<unknown>(), Promise.withResolvers<unknown>()];
    this.printGuard.start(this.guest);
    Assert.isTrue(await this.printGuard.setControlledAsync(true));
    this.answerPrintRule(true);
    this.guest.debugger.replies.set(CHOOSERS, () => choosers.promise);
    this.guest.debugger.replies.set(DISABLE, () => scripts.promise);
    this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE, String.empty);
    await Condition.waitAsync(() => this.guest.debugger.framed.includes(`a ${CHOOSERS}`) && this.clock.pending > 0);
    this.clock.advance(2000);
    await Condition.waitAsync(() => this.guest.debugger.framed.includes(`a ${DISABLE}`));

    choosers.reject(new Error("no choosers"));
    await yieldTurn();
    if (isOff)
      scripts.resolve({});
    else
      scripts.reject(new Error("no scripts"));
    await Condition.waitAsync(() => this.logs.some(t => /^Web view 1 (?:loads|has) a frame/u.test(t)));

    Assert.areEqual(isOff, this.guest.debugger.framed.includes(`a ${RUN}`));
    Assert.areEqual([`Web view 1 no longer holds a frame for the answer to ${CHOOSERS}: it took longer than 2000 ms`,
      `Web view 1 got a refusal of ${CHOOSERS} for a frame too late to hold it for that: Error: no choosers`,
      isOff ? "Web view 1 loads a frame without its scripts: the engine has not confirmed the print rule" : "Web view 1 has a frame without one of its settings: Error: no scripts"].join("|"),
    this.logs.filter(t => t.startsWith("Web view 1") && !t.startsWith("Web view 1 has a page without its print rule")).join("|"));
  }

  @TestMethod
  public async letsAFrameGoWhenItsSessionWasGoneForTheCallThatTurnsItsScriptsOffOnly(): Promise<void> {
    const { DISABLE, RUN } = WebViewFrameSessionsTests;
    this.printGuard.start(this.guest);
    Assert.isTrue(await this.printGuard.setControlledAsync(true));
    this.answerPrintRule(true);
    this.guest.debugger.replies.set(DISABLE, () => Promise.reject(new Error("Session with given id not found.")));

    this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE, String.empty);
    await Condition.waitAsync(() => this.guest.debugger.framed.includes(`a ${RUN}`));
    await yieldTurn();

    Assert.areEqual(1, this.guest.debugger.framed.filter(t => t === `a ${RUN}`).length);
    Assert.isFalse(this.logs.some(t => t.startsWith("Web view 1 load")));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async saysNothingOfAFrameThatIsGoneBeforeItCouldGoOn(isAgents: boolean): Promise<void> {
    const { ADD, CHOOSERS, DISABLE, RUN } = WebViewFrameSessionsTests;
    this.printGuard.start(this.guest);
    Assert.isTrue(await this.printGuard.setControlledAsync(isAgents));
    for (const method of [ADD, CHOOSERS, DISABLE, RUN])
      this.guest.debugger.replies.set(method, () => Promise.reject(new Error("Session with given id not found.")));

    this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE, String.empty);
    await Condition.waitAsync(() => this.guest.debugger.framed.includes(`a ${RUN}`));
    await yieldTurn();

    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  @TestData(false, true, false)
  @TestData(false, true, true)
  @TestData(true, false, false)
  @TestData(true, false, true)
  public async goesByThePrintRuleOfTheOwnerAFrameHasOnceItsFileChoosersAreAnswered(isAgents: boolean, isAgentsLater: boolean, isRefused: boolean): Promise<void> {
    const { CHOOSERS, DISABLE, RUN } = WebViewFrameSessionsTests;
    const answer = Promise.withResolvers<unknown>();
    this.printGuard.start(this.guest);
    Assert.isTrue(await this.printGuard.setControlledAsync(isAgents));
    this.answerPrintRule(true);
    this.guest.debugger.replies.set(CHOOSERS, () => answer.promise);
    this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE, String.empty);
    await Condition.waitAsync(() => this.guest.debugger.framed.includes(`a ${CHOOSERS}`));
    await yieldTurn();

    this.answerPrintRule(isRefused);
    const isHeld = await this.printGuard.setControlledAsync(isAgentsLater);
    answer.resolve({});
    await Condition.waitAsync(() => this.guest.debugger.framed.includes(`a ${RUN}`));
    await yieldTurn();

    Assert.areEqual(!isAgentsLater || !isRefused, isHeld);
    Assert.isFalse(this.guest.debugger.framed.includes(`a ${DISABLE}`));
    Assert.areEqual(isRefused ? "Web view 1 loads a frame with its scripts but without its print rule: the engine has not confirmed it" : String.empty,
      this.logs.filter(t => t.startsWith("Web view 1 load")).join("|"));
  }

  @TestMethod
  public async keepsAFrameWaitingWhenTheEngineRefusesToTurnItsScriptsOffToo(): Promise<void> {
    const { ADD, DISABLE, RUN } = WebViewFrameSessionsTests;
    this.printGuard.start(this.guest);
    await yieldTurn();
    Assert.isTrue(await this.printGuard.setControlledAsync(true));
    for (const method of [ADD, DISABLE])
      this.guest.debugger.replies.set(method, () => Promise.reject(new Error("refused")));

    this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE, String.empty);
    await Condition.waitAsync(() => this.logs.some(t => t.startsWith("Web view 1 has a frame")));

    Assert.areEqual("Web view 1 has a frame without one of its settings: Error: refused", this.logs.at(-1));
    Assert.isFalse(this.guest.debugger.framed.includes(`a ${RUN}`));
  }

  @TestMethod
  public async keepsAFrameWaitingWhenTheEngineDoesntRefuseItsFileChoosers(): Promise<void> {
    const { CHOOSERS, RUN } = WebViewFrameSessionsTests;
    this.printGuard.start(this.guest);
    this.guest.debugger.replies.set(CHOOSERS, () => Promise.reject(new Error("refused")));

    this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE, String.empty);
    await Condition.waitAsync(() => this.logs.length === 1);
    await yieldTurn();

    Assert.areEqual("Web view 1 has a frame without one of its settings: Error: refused", this.logs.join("|"));
    Assert.isFalse(this.guest.debugger.framed.includes(`a ${RUN}`));
  }

  @TestMethod
  @TestData({ frame: { id: "main" } }, "", "Page.createIsolatedWorld,Runtime.addBinding,Runtime.evaluate", "")
  @TestData({ frame: { id: "inner", parentId: "main" } }, "a", "Page.createIsolatedWorld,Runtime.addBinding,Runtime.evaluate", "a Page.createIsolatedWorld,a Runtime.addBinding,a Runtime.evaluate")
  @TestData({ frame: {} }, "", "", "")
  @TestData({}, "", "", "")
  public async refusesDropsAgainOnEachPageAFrameShows(params: object, session: string, sent: string, framed: string): Promise<void> {
    this.guest.debugger.replies.set("Page.createIsolatedWorld", () => Promise.resolve({ executionContextId: 7 }));

    this.sessions.receive(this.guest, "Page.frameNavigated", params, WebViewFrameSessionsTests.PAGE, session);
    await yieldTurn();

    Assert.areEqual(sent, this.guest.debugger.methods().join(","));
    Assert.areEqual(framed, this.guest.debugger.framed.join(","));
    Assert.areEqual(sent.length === 0 ? 0 : 1, this.guest.debugger.sent.filter(t => Reflect.get(t.params, "contextId") === 7).length);
  }

  @TestMethod
  public async tellsWhenAPageAFrameShowsTakesDrops(): Promise<void> {
    this.guest.debugger.replies.set("Page.createIsolatedWorld", () => Promise.reject(new Error("refused")));

    this.sessions.receive(this.guest, "Page.frameNavigated", { frame: { id: "main" } }, WebViewFrameSessionsTests.PAGE, String.empty);
    await yieldTurn();

    Assert.areEqual("Web view 1 has a page or a frame that takes dropped files, or tells of none it refuses: Error: refused", this.logs.join("|"));
  }

  @TestMethod
  @TestData("nothing", true, "false")
  @TestData("nothing", false, "true")
  @TestData("the frame leaves", true, "true")
  @TestData("its session ends", true, "true")
  @TestData("a reset", true, "true")
  public async asksThePagesAroundAFrameThatTheyShowWhetherTheyKeepAScrollUntilTheFrameHasGone(way: string, hasSwipes: boolean, expected: string): Promise<void> {
    const sessions = new WebViewFrameSessions("1", this.privacyGuard, this.printGuard, t => this.logs.push(t), "0", hasSwipes);
    const { replies } = this.guest.debugger;
    replies.set("Page.createIsolatedWorld", () => Promise.resolve({ executionContextId: 7 }));
    replies.set("DOM.getFrameOwner", () => Promise.resolve({ backendNodeId: 4 }));
    replies.set("DOM.resolveNode", () => Promise.resolve({ object: { objectId: "owner" } }));
    replies.set("Runtime.callFunctionOn", () => Promise.resolve({ result: { value: false } }));
    const move = { sideways: -20, down: 0, isFree: true, isInner: true, session: "a", context: 7 };
    sessions.receive(this.guest, "Page.frameNavigated", { frame: { id: "main", url: WebViewFrameSessionsTests.PAGE } }, WebViewFrameSessionsTests.PAGE, String.empty);
    sessions.receive(this.guest, "Page.frameNavigated", { frame: { id: "child", parentId: "main", url: "https://other.example/" } }, WebViewFrameSessionsTests.PAGE, "a");
    await yieldTurn();

    if (way === "the frame leaves")
      sessions.receive(this.guest, "Page.frameDetached", { frameId: "child", reason: "remove" }, WebViewFrameSessionsTests.PAGE, "a");
    if (way === "its session ends")
      sessions.receive(this.guest, "Target.detachedFromTarget", { sessionId: "a" }, WebViewFrameSessionsTests.PAGE, String.empty);
    if (way === "a reset")
      sessions.reset();

    Assert.areEqual(expected, String(await sessions.keepsSidewaysAsync(this.guest, move, 0)));
  }

  private answerPrintRule(isRefused: boolean): void {
    this.guest.debugger.replies.set(WebViewFrameSessionsTests.ADD, params => isRefused && Reflect.get(params, "worldName") === "noldova.prints"
      ? Promise.reject(new Error("refused")) : Promise.resolve({ identifier: "1" }));
  }

  private async attachAsync(session: string): Promise<string> {
    this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: session }, WebViewFrameSessionsTests.PAGE, String.empty);
    Assert.areEqual(0, this.guest.debugger.framed.length);
    await Condition.waitAsync(() => this.guest.debugger.framed.includes(`${session} ${WebViewFrameSessionsTests.RUN}`));
    return this.guest.debugger.framed.splice(0).map(t => t.slice(session.length + 1)).join(",");
  }
}
