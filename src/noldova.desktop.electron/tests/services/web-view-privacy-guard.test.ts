/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate as yieldTurn } from "node:timers/promises";
import { createContext, runInContext } from "node:vm";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewPrivacy, WebViewThirdPartyCookies } from "@noldova/desktop.protocol";

import { Resources } from "../../src/resources.js";
import { WebViewFrameSessions } from "../../src/services/web-view-frame-sessions.js";
import { WebViewPrintGuard } from "../../src/services/web-view-print-guard.js";
import { WebViewPrivacyGuard } from "../../src/services/web-view-privacy-guard.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewPrivacyGuardTests {
  private static readonly PAGE: string = "https://example.com/";
  private static readonly ADD: string = "Page.addScriptToEvaluateOnNewDocument";
  private static readonly REMOVE: string = "Page.removeScriptToEvaluateOnNewDocument";
  private static readonly SKIP: string = "Network.setBypassServiceWorker";

  private readonly clock: FakeClock = new FakeClock();
  private readonly logs: string[] = [];
  private privacy: WebViewPrivacy | null = new WebViewPrivacy(WebViewThirdPartyCookies.Block, undefined, undefined, true, ["exempt.org"]);

  @TestMethod
  public async sendsTheEngineOnlyWhatChangesBetweenPagesAndNothingWithoutSettings(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    const prepareAsync = async (url: string, isNetworkEnabled: boolean = false): Promise<string> => {
      const sent = guest.debugger.sent.length;
      await guard.prepareAsync(guest, url, isNetworkEnabled);
      await yieldTurn();
      return guest.debugger.sent.slice(sent).map(({ method, params }) => `${method}${method === "Network.setCookieControls" ? ` ${String(Reflect.get(params, "enableThirdPartyCookieRestriction"))}` : String.empty}`).join(",");
    };
    const settings = this.privacy;
    this.privacy = null;
    const without = await prepareAsync(WebViewPrivacyGuardTests.PAGE);
    this.privacy = settings;

    const first = await prepareAsync(WebViewPrivacyGuardTests.PAGE);
    const again = await prepareAsync(`${WebViewPrivacyGuardTests.PAGE}next`);
    const other = await prepareAsync("https://example.net/");
    const holds = [guard.hides("Network.requestWillBeSent", false), guard.hides("Network.requestWillBeSent", true), guard.hides("Page.loadEventFired", false), guard.absorbs("Network.disable"), guard.absorbs("Network.enable")];
    const exempt = await prepareAsync("https://www.exempt.org/");
    const released = [guard.hides("Network.requestWillBeSent", false), guard.absorbs("Network.disable")];
    const shared = [await prepareAsync(WebViewPrivacyGuardTests.PAGE, true), await prepareAsync("https://exempt.org/", true)];
    this.privacy = new WebViewPrivacy(undefined, undefined, undefined, true);
    const signal = await prepareAsync(WebViewPrivacyGuardTests.PAGE);
    this.privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block);
    const cookies = await prepareAsync(WebViewPrivacyGuardTests.PAGE);

    const add = WebViewPrivacyGuardTests.ADD;
    const remove = "Page.removeScriptToEvaluateOnNewDocument";
    Assert.areEqual(String.empty, without);
    Assert.areEqual(`Network.enable,Network.setCookieControls true,${add}`, first);
    Assert.areEqual(String.empty, again);
    Assert.areEqual(`${remove},${add}`, other);
    Assert.areEqual("true,false,false,true,false", holds.join(","));
    Assert.areEqual(`Network.setCookieControls false,${remove},Network.disable`, exempt);
    Assert.areEqual("false,false", released.join(","));
    Assert.areEqual(`Network.setCookieControls true,${add}|Network.setCookieControls false,${remove}`, shared.join("|"));
    Assert.areEqual(`Network.enable,${add}`, signal);
    Assert.areEqual(`Network.setCookieControls true,${remove}`, cookies);
    Assert.areEqual(String.empty, this.logs.join(","));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public async appliesItAgainToANewPageAndLetsThePageLoadWhenTheEngineRefusesOrIsLate(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    const next = this.createGuest();
    const controls = (): number => next.debugger.methods().filter(t => t === "Network.setCookieControls").length;

    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    next.debugger.replies.set("Network.setCookieControls", () => Promise.reject(new Error("refused")));
    next.debugger.replies.set("Network.enable", () => new Promise(() => undefined));
    await guard.prepareAsync(next, WebViewPrivacyGuardTests.PAGE, false);
    const refused = controls();
    next.debugger.replies.set("Network.setCookieControls", () => new Promise(() => undefined));
    const late = guard.prepareAsync(next, WebViewPrivacyGuardTests.PAGE, false);
    await Condition.waitAsync(() => this.clock.pending === 1);
    this.clock.advance(2000);
    await late;
    next.debugger.replies.delete("Network.setCookieControls");
    next.debugger.replies.set("Network.enable", () => Promise.reject(new Error("no domain")));
    await guard.prepareAsync(next, WebViewPrivacyGuardTests.PAGE, false);

    const reason = (text: string): string => `Web view 1 loads a page without its profile's privacy settings: Error: ${text}`;
    Assert.areEqual(1, refused);
    Assert.areEqual(3, controls());
    Assert.areEqual([reason("refused"), reason("the engine did not answer in time"), reason("no domain")].join("|"), this.logs.join("|"));
  }

  @TestMethod
  public async removesTheSignalsScriptWhenTheCookieSetupFailsSoAnExemptPageLoadsWithoutIt(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    const added = Promise.withResolvers<unknown>();
    guest.debugger.replies.set(WebViewPrivacyGuardTests.ADD, () => added.promise);
    guest.debugger.replies.set("Network.setCookieControls", () => Promise.reject(new Error("refused")));

    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    guest.debugger.replies.delete("Network.setCookieControls");
    await guard.prepareAsync(guest, "https://exempt.org/", false);
    added.resolve({ identifier: "late" });
    await Condition.waitAsync(() => guest.debugger.methods().includes(WebViewPrivacyGuardTests.REMOVE));

    Assert.areEqual(JSON.stringify({ method: WebViewPrivacyGuardTests.REMOVE, params: { identifier: "late" } }), JSON.stringify(guest.debugger.sent.at(-1)));
    Assert.areEqual(1, guest.debugger.methods().filter(t => t === WebViewPrivacyGuardTests.ADD).length);
    Assert.areEqual("Web view 1 loads a page without its profile's privacy settings: Error: refused", this.logs.join("|"));
  }

  @TestMethod
  public async keepsTheSettingsOfAPageAttachedAgainWhenTheSetupBeforeItFailsLate(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    const earlier = Promise.withResolvers<unknown>();
    guest.debugger.replies.set("Network.setCookieControls", () => earlier.promise);

    const first = guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    await Condition.waitAsync(() => this.clock.pending === 1);
    guard.reset();
    guest.debugger.replies.delete("Network.setCookieControls");
    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    const removes = guest.debugger.methods().filter(t => t === WebViewPrivacyGuardTests.REMOVE).length;
    earlier.reject(new Error("refused"));
    await first;
    await yieldTurn();

    Assert.isTrue(guard.absorbs("Network.disable"));
    Assert.isTrue(guard.hides("Network.requestWillBeSent", false));
    Assert.areEqual(removes, guest.debugger.methods().filter(t => t === WebViewPrivacyGuardTests.REMOVE).length);
  }

  @TestMethod
  public async keepsTheSettingsOfANewerPageWhenAnOlderPagesSetupOnTheSameAttachmentIsLate(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    const earlier = Promise.withResolvers<unknown>();
    guest.debugger.replies.set("Network.setCookieControls", () => earlier.promise);

    const exempt = guard.prepareAsync(guest, "https://exempt.org/", false);
    await Condition.waitAsync(() => this.clock.pending === 1);
    guest.debugger.replies.delete("Network.setCookieControls");
    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    const sent = guest.debugger.sent.length;
    earlier.reject(new Error("late"));
    await exempt;
    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    await yieldTurn();

    Assert.isTrue(guard.absorbs("Network.disable"));
    Assert.areEqual(String.empty, guest.debugger.methods().slice(sent).join(","));
  }

  @TestMethod
  public async sendsEveryControlForAPageWhoseSettingsChangeWhileAnOlderSetupIsPending(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    this.privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block);
    const earlier = Promise.withResolvers<unknown>();
    guest.debugger.replies.set("Network.setCookieControls", () => earlier.promise);

    const older = guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    await Condition.waitAsync(() => this.clock.pending === 1);
    guest.debugger.replies.delete("Network.setCookieControls");
    this.privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block, undefined, undefined, true);
    const sent = guest.debugger.sent.length;
    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    const newer = guest.debugger.methods().slice(sent).join(",");
    earlier.reject(new Error("refused"));
    await older;

    Assert.areEqual(`Network.enable,Network.setCookieControls,${WebViewPrivacyGuardTests.ADD}`, newer);
    Assert.isTrue(guard.absorbs("Network.disable"));
  }

  @TestMethod
  public async holdsASecondExemptPageUntilTheBlockingOfThePageBeforeIsLiftedAndLiftsItAgainWhenRefused(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    const lifts = (): number => guest.debugger.sent.filter(t => t.method === "Network.setCookieControls" && Reflect.get(t.params, "enableThirdPartyCookieRestriction") === false).length;
    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    const earlier = Promise.withResolvers<unknown>();
    guest.debugger.replies.set("Network.setCookieControls", () => earlier.promise);
    let isLoaded = false;

    const first = guard.prepareAsync(guest, "https://exempt.org/", false);
    const second = guard.prepareAsync(guest, "https://www.exempt.org/", false).then(() => isLoaded = true);
    await yieldTurn();
    const isEarly = isLoaded;
    guest.debugger.replies.delete("Network.setCookieControls");
    earlier.reject(new Error("refused"));
    await Promise.all([first, second]);

    Assert.isFalse(isEarly);
    Assert.areEqual(2, lifts());
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  public async addsARefusedSignalsScriptAgainForAPageWhoseCookieSettingChangesMeanwhile(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    const replies: (() => Promise<unknown>)[] = [() => Promise.reject(new Error("refused"))];
    guest.debugger.replies.set(WebViewPrivacyGuardTests.ADD, () => replies.shift()?.() ?? Promise.resolve({ identifier: "script-2" }));
    const earlier = Promise.withResolvers<unknown>();
    guest.debugger.replies.set("Network.setCookieControls", () => earlier.promise);

    const older = guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    await Condition.waitAsync(() => this.logs.length === 1);
    guest.debugger.replies.delete("Network.setCookieControls");
    this.privacy = new WebViewPrivacy(undefined, undefined, undefined, true);
    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    earlier.resolve({});
    await older;

    Assert.areEqual(2, guest.debugger.methods().filter(t => t === WebViewPrivacyGuardTests.ADD).length);
    Assert.areEqual("Web view 1 loads a page without its module's script: Error: refused", this.logs.join("|"));
  }

  @TestMethod
  public async sendsTheNextPageOnlyTheNetworkCallTheEngineRefusedAndWaitsForNoAnswerToIt(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    const prepareAsync = async (url: string): Promise<string> => {
      const sent = guest.debugger.sent.length;
      await guard.prepareAsync(guest, url, false);
      await yieldTurn();
      return guest.debugger.methods().slice(sent).join(",");
    };
    guest.debugger.replies.set("Network.enable", () => Promise.reject(new Error("no domain")));
    await prepareAsync(WebViewPrivacyGuardTests.PAGE);
    guest.debugger.replies.set("Network.enable", () => new Promise(() => undefined));

    const enabled = await prepareAsync(WebViewPrivacyGuardTests.PAGE);
    const again = await prepareAsync(WebViewPrivacyGuardTests.PAGE);
    guest.debugger.replies.set("Network.disable", () => Promise.reject(new Error("no domain")));
    await prepareAsync("https://exempt.org/");
    const disabled = await prepareAsync("https://exempt.org/");

    Assert.areEqual("Network.enable||Network.disable", [enabled, again, disabled].join("|"));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public async removesTheSignalsScriptBeforeThePageLoadsWhenTheEngineRefusesTheCookieSetting(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    const refusal = Promise.withResolvers<unknown>();
    guest.debugger.replies.set("Network.setCookieControls", () => refusal.promise);

    const prepared = guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    await yieldTurn();
    refusal.reject(new Error("refused"));
    await prepared;

    Assert.areEqual(JSON.stringify({ method: WebViewPrivacyGuardTests.REMOVE, params: { identifier: "script-1" } }), JSON.stringify(guest.debugger.sent.at(-1)));
  }

  @TestMethod
  public async removesTheSignalsScriptAgainForTheNextPageWhenTheEngineRefusedToAndWaitsForNoAnswerToIt(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    const exemptAsync = async (): Promise<string> => {
      const sent = guest.debugger.sent.length;
      await guard.prepareAsync(guest, "https://exempt.org/", false);
      await yieldTurn();
      return JSON.stringify(guest.debugger.sent.slice(sent));
    };
    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    await yieldTurn();
    guest.debugger.replies.set(WebViewPrivacyGuardTests.REMOVE, () => Promise.reject(new Error("refused")));
    await exemptAsync();
    guest.debugger.replies.set(WebViewPrivacyGuardTests.REMOVE, () => new Promise(() => undefined));

    const next = await exemptAsync();
    const last = await exemptAsync();

    Assert.areEqual(JSON.stringify([{ method: WebViewPrivacyGuardTests.REMOVE, params: { identifier: "script-1" } }]), next);
    Assert.areEqual("[]", last);
  }

  @TestMethod
  public async keepsWaitingForANewerPageWhenTheLimitOfAnOlderOneWithTheSameSettingsPasses(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    const reply = Promise.withResolvers<unknown>();
    guest.debugger.replies.set("Network.setCookieControls", () => reply.promise);

    const older = guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    this.clock.advance(1000);
    const newer = guard.prepareAsync(guest, `${WebViewPrivacyGuardTests.PAGE}next`, false);
    this.clock.advance(1000);
    await older;
    reply.resolve({});
    await newer;
    const sent = guest.debugger.sent.length;
    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);

    Assert.areEqual(`Network.enable,Network.setCookieControls,${WebViewPrivacyGuardTests.ADD}`, guest.debugger.methods().join(","));
    Assert.areEqual(sent, guest.debugger.sent.length);
    Assert.areEqual("Web view 1 loads a page without its profile's privacy settings: Error: the engine did not answer in time", this.logs.join("|"));
  }

  @TestMethod
  public async registersTheSignalsScriptAgainOnTheNextGuardedPageAfterTheEngineRefusedIt(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    const replies: (() => Promise<unknown>)[] = [() => Promise.reject(new Error("refused")), () => Promise.resolve({ identifier: "script-2" })];
    guest.debugger.replies.set(WebViewPrivacyGuardTests.ADD, () => replies.shift()?.() ?? Promise.resolve({}));
    const adds = (): number => guest.debugger.methods().filter(t => t === WebViewPrivacyGuardTests.ADD).length;

    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    await yieldTurn();
    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    await yieldTurn();
    const again = adds();
    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    await guard.prepareAsync(guest, "https://exempt.org/", false);
    await yieldTurn();

    Assert.areEqual(2, again);
    Assert.areEqual(2, adds());
    Assert.areEqual(JSON.stringify({ method: WebViewPrivacyGuardTests.REMOVE, params: { identifier: "script-2" } }),
      JSON.stringify(guest.debugger.sent.find(t => t.method === WebViewPrivacyGuardTests.REMOVE)));
    Assert.areEqual("Web view 1 loads a page without its module's script: Error: refused", this.logs.join("|"));
  }

  @TestMethod
  public async sendsAFrameOnlyTheSettingsThatAreOn(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    const startAsync = async (session: string): Promise<string> => {
      await Promise.all(guard.startFrame(guest, guard.pageControls, session));
      return guest.debugger.framed.splice(0).join(",");
    };

    const inactive = await startAsync("a");
    await WebViewPrivacyGuardTests.showAsync(guard, guest, WebViewPrivacyGuardTests.PAGE);
    const both = await startAsync("b");

    Assert.areEqual("a Target.setAutoAttach", inactive);
    Assert.areEqual(`b Target.setAutoAttach,b Network.enable,b Network.setCookieControls,b ${WebViewPrivacyGuardTests.ADD}`, both);
  }

  @TestMethod
  public async leavesOutServiceWorkersInThePageAndItsFramesWhileAnAgentHasIt(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    const readFrames = (): string => guest.debugger.framed.splice(0).join(",");
    const readSkips = (): string => guest.debugger.sent.splice(0).filter(t => t.method === WebViewPrivacyGuardTests.SKIP).map(t => String(Reflect.get(t.params, "bypass"))).join(",");
    await guard.attachAsync(guest);
    const own = `${guest.debugger.methods().join(",")} ${readSkips()}`;

    guard.setControlled(true, false, ["a"]);
    guard.setControlled(true, false, ["a"]);
    const taken = `${guest.debugger.methods().join(",")} ${readFrames()} ${readSkips()}`;
    await Promise.all(guard.startFrame(guest, guard.pageControls, "b"));
    const plainFrame = `${readFrames()} ${readSkips()}`;
    await WebViewPrivacyGuardTests.showAsync(guard, guest, WebViewPrivacyGuardTests.PAGE);
    const guarded = guest.debugger.methods().join(",");
    await Promise.all(guard.startFrame(guest, guard.pageControls, "c"));
    const guardedFrame = readFrames();
    guest.debugger.sent.length = 0;
    guard.setControlled(false, false, ["a"]);
    const givenBack = `${guest.debugger.methods().join(",")} ${readFrames()} ${readSkips()}`;

    const { ADD, SKIP } = WebViewPrivacyGuardTests;
    Assert.areEqual("Target.setAutoAttach ", own);
    Assert.areEqual(`Network.enable,${SKIP},Network.enable,${SKIP} a Network.enable,a ${SKIP} true,true`, taken);
    Assert.areEqual(`b Target.setAutoAttach,b Network.enable,b ${SKIP} true`, plainFrame);
    Assert.areEqual(`Network.setCookieControls,${ADD}`, guarded);
    Assert.areEqual(`c Target.setAutoAttach,c ${SKIP},c Network.enable,c Network.setCookieControls,c ${ADD}`, guardedFrame);
    Assert.areEqual(`${SKIP},${SKIP} a ${SKIP} false,false`, givenBack);
  }

  @TestMethod
  public async keepsTheNetworkOnFromAnAgentsTakeUntilThePageIsAttachedAgainSinceTheRuleEndsWithIt(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    const { PAGE, SKIP } = WebViewPrivacyGuardTests;
    const read = (): string => [guard.absorbs("Network.disable"), guard.absorbs(SKIP), guard.hides("Network.requestWillBeSent", false), guard.hides("Network.requestWillBeSent", true)].join(",");
    await guard.attachAsync(guest);
    const own = read();

    guard.setControlled(true, true, []);
    const taken = `${guest.debugger.methods().join(",")} ${read()}`;
    await WebViewPrivacyGuardTests.showAsync(guard, guest, PAGE);
    await WebViewPrivacyGuardTests.showAsync(guard, guest, "https://exempt.org/");
    guard.setControlled(false, true, []);
    const givenBack = read();
    const methods = guest.debugger.methods();
    guard.reset();
    await guard.attachAsync(guest);

    Assert.areEqual("false,false,false,false", own);
    Assert.areEqual(`Target.setAutoAttach,${SKIP} true,true,true,false`, taken);
    Assert.areEqual("true,false,true,false", givenBack);
    Assert.isFalse(methods.includes("Network.enable") || methods.includes("Network.disable"));
    Assert.areEqual("false,false,false,false", read());
  }

  @TestMethod
  public async leavesOutServiceWorkersFromTheStartInAPageAttachedForAnAgent(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    guard.setControlled(true, false, []);
    const isBefore = guard.skipsWorkers;

    await guard.attachAsync(guest);

    Assert.isTrue(isBefore);
    Assert.areEqual(`Target.setAutoAttach,Network.enable,${WebViewPrivacyGuardTests.SKIP}`, guest.debugger.methods().join(","));
    Assert.isTrue(guard.absorbs("Network.disable"));
  }

  @TestMethod
  public async tellsThatServiceWorkersMayRunWhenTheEngineRefusesTheRuleButNotForAFrameThatHasGone(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    const other = this.createGuest();
    const takeAsync = async (reason: string): Promise<boolean> => {
      guest.debugger.replies.set(WebViewPrivacyGuardTests.SKIP, () => Promise.reject(new Error(reason)));
      guard.setControlled(true, false, ["a"]);
      await yieldTurn();
      const isSkipped = guard.skipsWorkers;
      guard.setControlled(false, false, []);
      await yieldTurn();
      return isSkipped;
    };
    await guard.attachAsync(guest);

    const gone = await takeAsync("Session with given id not found.");
    const refused = await takeAsync("Broken");
    guard.setControlled(true, false, []);
    await guard.attachAsync(other);
    await yieldTurn();

    Assert.isTrue(gone);
    Assert.isFalse(refused);
    Assert.isTrue(guard.skipsWorkers);
    Assert.isTrue(this.logs.length > 0 && this.logs.every(t => t.includes("Broken")));
  }

  @TestMethod
  public async attachesAPageItsFramesAndWorkersToTheirWorkersAlsoWithoutAScriptAndLetsEachRun(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();

    await guard.attachAsync(guest);
    await Promise.all(guard.startFrame(guest, guard.pageControls, "a"));
    const attached = JSON.stringify(guest.debugger.sent.filter(t => t.method === "Target.setAutoAttach").map(t => t.params));
    guest.debugger.framed.length = 0;
    this.receive(guard, guest, "Target.attachedToTarget", { sessionId: "w", targetInfo: { type: "worker" }, waitingForDebugger: true });
    await Condition.waitAsync(() => guest.debugger.framed.includes("w Runtime.runIfWaitingForDebugger"));

    const all = { autoAttach: true, waitForDebuggerOnStart: true, flatten: true, filter: [{ type: "iframe" }, { type: "worker" }, { type: "service_worker" }] };
    Assert.areEqual(JSON.stringify([all, all]), attached);
    Assert.areEqual("w Target.setAutoAttach,w Runtime.evaluate,w Runtime.runIfWaitingForDebugger", guest.debugger.framed.join(","));
  }

  @TestMethod
  public readsTheProfilesScriptForAServiceWorkerByItsOwnSite(): void {
    const privacy = new WebViewPrivacy(undefined, undefined, undefined, undefined, ["exempt.org"], "void 0;");
    const read = (scope: string, given: WebViewPrivacy | null = privacy): string | null => WebViewPrivacyGuard.readWorkerScript(given, scope);

    Assert.areEqual(Resources.formatPrivacyScript("void 0;", "https://example.com"), read("https://example.com/app/"));
    Assert.areEqual(",,,", [read("https://www.exempt.org/"), read("no address"), read("https://example.com/", null), read("https://example.com/", new WebViewPrivacy())].join());
  }

  @TestMethod
  public async logsAWorkerItCantStartUnlessItHasGone(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();

    for (const failure of ["Session with given id not found.", "refused"]) {
      guest.debugger.replies.set("Runtime.runIfWaitingForDebugger", () => Promise.reject(new Error(failure)));
      await guard.startWorkerAsync(guest, guard.pageControls, "w", "worker", true);
    }

    Assert.areEqual("Web view 1 loads a page without its profile's privacy settings: Error: refused", this.logs.join("|"));
  }

  @TestMethod
  public async runsTheProfilesScriptWithThePagesOriginInThePageItsFramesAndWorkersButNotOnAnExemptSite(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    this.privacy = new WebViewPrivacy(undefined, undefined, undefined, undefined, ["exempt.org"], "void 0;");
    const prepareAsync = async (url: string): Promise<string> => {
      const sent = guest.debugger.sent.length;
      await WebViewPrivacyGuardTests.showAsync(guard, guest, url, true);
      await yieldTurn();
      return JSON.stringify(guest.debugger.sent.slice(sent).map(t => Object.values(t.params).filter(u => !Object.isBoolean(u))));
    };
    const attachAsync = async (type: string, waitingForDebugger: boolean): Promise<string> => {
      this.receive(guard, guest, "Target.attachedToTarget", { sessionId: "s", targetInfo: { type }, waitingForDebugger }, true);
      await Condition.waitAsync(() => guest.debugger.framed.includes("s Runtime.runIfWaitingForDebugger"));
      return guest.debugger.framed.splice(0).map(t => t.slice(2)).join(",");
    };
    const source = (origin: string): string => Resources.formatPagePrivacyScript("void 0;", origin);

    const first = await prepareAsync(WebViewPrivacyGuardTests.PAGE);
    const same = await prepareAsync(`${WebViewPrivacyGuardTests.PAGE}next`);
    const attached = [await attachAsync("iframe", true), await attachAsync("worker", true), await attachAsync("worker", false), await attachAsync("service_worker", true)];
    const other = await prepareAsync("https://example.net/");
    const exempt = await prepareAsync("https://exempt.org/");
    const after = await attachAsync("worker", true);

    Assert.areEqual(JSON.stringify([[source("https://example.com")]]), first);
    Assert.areEqual("[]", same);
    Assert.areEqual(["Page.enable,Runtime.addBinding,Target.setAutoAttach,Page.addScriptToEvaluateOnNewDocument,Page.addScriptToEvaluateOnNewDocument,Page.setInterceptFileChooserDialog,Page.addScriptToEvaluateOnNewDocument,Page.addScriptToEvaluateOnNewDocument,Runtime.addBinding,Page.addScriptToEvaluateOnNewDocument,Runtime.runIfWaitingForDebugger",
      "Target.setAutoAttach,Runtime.evaluate,Runtime.evaluate,Runtime.runIfWaitingForDebugger", ...Array<string>(2).fill("Target.setAutoAttach,Runtime.evaluate,Runtime.runIfWaitingForDebugger")].join("|"), attached.join("|"));
    Assert.areEqual(JSON.stringify([["script-1"], [source("https://example.net")]]), other);
    Assert.areEqual(JSON.stringify([["script-1"]]), exempt);
    Assert.areEqual("Target.setAutoAttach,Runtime.evaluate,Runtime.runIfWaitingForDebugger", after);
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  public async keepsAScriptOutOfTheNextSiteWhenTheEngineNamesItLateOrRefusesToRemoveIt(): Promise<void> {
    this.privacy = new WebViewPrivacy(undefined, undefined, undefined, undefined, ["exempt.org"], "self.ran.push(pageOrigin);");
    for (const isLate of [true, false]) {
      const guard = this.create();
      const guest = this.createGuest();
      const added = Promise.withResolvers<unknown>();
      if (isLate)
        guest.debugger.replies.set(WebViewPrivacyGuardTests.ADD, () => added.promise);
      else
        guest.debugger.replies.set(WebViewPrivacyGuardTests.REMOVE, () => Promise.reject(new Error("refused")));
      const runs = (origin: string, ...ancestors: string[]): string => {
        const ran: string[] = [];
        for (const { method, params } of guest.debugger.sent)
          if (method === WebViewPrivacyGuardTests.ADD)
            runInContext(String(Reflect.get(params, "source")), createContext({ self: { ran, location: { origin, ancestorOrigins: ancestors } } }));
        return ran.join(",");
      };

      await WebViewPrivacyGuardTests.showAsync(guard, guest, WebViewPrivacyGuardTests.PAGE);
      await yieldTurn();
      await WebViewPrivacyGuardTests.showAsync(guard, guest, "https://exempt.org/");
      await yieldTurn();
      const exempt = [runs("https://exempt.org"), runs("https://example.com", "https://exempt.org")];
      await WebViewPrivacyGuardTests.showAsync(guard, guest, "https://example.net/");
      const other = [runs("https://example.net"), runs("null", "https://example.com", "https://example.net"), runs("https://exempt.org", "https://example.net")];

      Assert.areEqual("|", exempt.join("|"));
      Assert.areEqual("https://example.net|https://example.net|https://example.net", other.join("|"));
      Assert.areEqual("https://example.com", runs("https://example.com"));
    }
    Assert.areEqual("Web view 1 keeps a script its next page has no use for, and tries to remove it again then: Error: refused", [...new Set(this.logs)].join("|"));
  }

  @TestMethod
  public async tellsWhetherTheEngineMayStillRunAScriptOfTheSameOriginThatCantBeRemovedInTime(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    const set = (script: string | null, sites: readonly string[] = []): void => {
      this.privacy = new WebViewPrivacy(undefined, undefined, undefined, undefined, sites, script);
    };
    const may = (url: string = WebViewPrivacyGuardTests.PAGE, isRedirect: boolean = false): boolean => guard.mayRunOldScript(guest, url, isRedirect);
    const added = Promise.withResolvers<unknown>();
    guest.debugger.replies.set(WebViewPrivacyGuardTests.ADD, () => added.promise);
    guest.debugger.replies.set(WebViewPrivacyGuardTests.REMOVE, () => Promise.reject(new Error("refused")));

    set("1;");
    const before = may();
    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    const same = [may(), may(String.empty), guard.mayRunOldScript(this.createGuest(), WebViewPrivacyGuardTests.PAGE, false)];
    set("2;");
    const changed = [may("https://example.net/"), may()];
    set("1;", ["example.com"]);
    const exempt = may();
    added.resolve({ identifier: "1" });
    await yieldTurn();
    const named = may();
    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    await yieldTurn();
    const refused = may();

    Assert.areEqual("false|false,false,false|false,true|true|false|true", [before, same.join(","), changed.join(","), exempt, named, refused].map(String).join("|"));
  }

  @TestMethod
  public async setsTheSignalForAViewWithoutAnAddressAndOnlyForItsOwnPageOnceItHasOne(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    this.privacy = new WebViewPrivacy(undefined, undefined, undefined, true);
    const read = (origin: string): boolean => {
      const source = String(Reflect.get(guest.debugger.sent.findLast(t => t.method === WebViewPrivacyGuardTests.ADD)?.params ?? {}, "source"));
      const page = createContext({ location: { origin, ancestorOrigins: [] } });
      runInContext("class Navigator {} globalThis.self = globalThis; globalThis.Navigator = Navigator;", page);
      runInContext(source, page);
      return runInContext("new Navigator().globalPrivacyControl === true", page) as boolean;
    };

    await guard.prepareAsync(guest, String.empty, false);
    const without = read("https://example.net");
    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    const own = read("https://example.com");
    const other = read("https://example.net");

    Assert.areEqual("true,true,false", [without, own, other].join(","));
  }

  @TestMethod
  public async keepsTheSettingsALoadBeganWithThroughItsRedirects(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    const added = (): string => guest.debugger.sent.filter(t => t.method === WebViewPrivacyGuardTests.ADD).map(t => String(Reflect.get(t.params, "source")).split("\n")[1]).join(",");
    const set = (script: string, sites: readonly string[]): void => {
      this.privacy = new WebViewPrivacy(undefined, undefined, undefined, undefined, sites, script);
    };
    guest.debugger.replies.set(WebViewPrivacyGuardTests.ADD, () => new Promise(() => undefined));

    set("1;", []);
    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    set("2;", ["example.com"]);
    await guard.prepareAsync(guest, "https://example.net/", false, true);
    const isKept = !guard.mayRunOldScript(guest, WebViewPrivacyGuardTests.PAGE, true);
    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false, true);
    const isOver = guard.mayRunOldScript(guest, WebViewPrivacyGuardTests.PAGE, false);

    Assert.areEqual("1;,2;", added());
    Assert.isTrue(isKept && isOver);
  }

  @TestMethod
  public async logsNoScriptItCantRemoveFromAPageThatHasGone(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    guest.debugger.replies.set(WebViewPrivacyGuardTests.REMOVE, () => Promise.reject(new Error("target closed while handling command")));

    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    await yieldTurn();
    await guard.prepareAsync(guest, "https://exempt.org/", false);
    await yieldTurn();

    Assert.isTrue(guest.debugger.methods().includes(WebViewPrivacyGuardTests.REMOVE));
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  public async givesAFrameAndAWorkerTheSettingsOfThePageThatShowsThemWhileAndAfterAnotherLoads(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    this.privacy = new WebViewPrivacy(undefined, undefined, undefined, undefined, ["exempt.org"], "void 0;");
    const attachAsync = async (type: string, next: string | null): Promise<string> => {
      const from = guest.debugger.sent.length;
      this.receive(guard, guest, "Target.attachedToTarget", { sessionId: "s", targetInfo: { type }, waitingForDebugger: true });
      const prepared = Object.isNull(next) ? null : guard.prepareAsync(guest, next, false);
      await Condition.waitAsync(() => guest.debugger.framed.includes("s Runtime.runIfWaitingForDebugger"));
      await prepared;
      const method = type === "worker" ? "Runtime.evaluate" : WebViewPrivacyGuardTests.ADD;
      const isSent = guest.debugger.framed.splice(0).includes(`s ${method}`);
      const rules = [Resources.fileDropScript, Resources.absentInPageScript, Resources.absentInWorkerScript];
      const sent = guest.debugger.sent.slice(from).filter(t => t.method === method
        && !rules.some(rule => [Reflect.get(t.params, "source"), Reflect.get(t.params, "expression")].includes(rule))).at(-1);
      return isSent && sent !== undefined ? String(Reflect.get(sent.params, type === "worker" ? "expression" : "source")) : "none";
    };
    const readAsync = async (next: string): Promise<readonly string[]> =>
      [await attachAsync("worker", next), await attachAsync("iframe", null), await attachAsync("worker", null)];

    await WebViewPrivacyGuardTests.showAsync(guard, guest, WebViewPrivacyGuardTests.PAGE);
    const own = await readAsync("https://exempt.org/");
    await WebViewPrivacyGuardTests.showAsync(guard, guest, "https://exempt.org/");
    const exempt = await readAsync(WebViewPrivacyGuardTests.PAGE);

    const worker = Resources.formatPrivacyScript("void 0;", "https://example.com");
    const frame = Resources.formatPagePrivacyScript("void 0;", "https://example.com");
    Assert.areEqual([worker, frame, worker].join("|"), own.join("|"));
    Assert.isFalse(worker.includes("location"));
    Assert.areEqual("none|none|none", exempt.join("|"));
  }

  @TestMethod
  public async givesThePageThatStaysItsSettingsBackWhenANavigationShowsNoPage(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    this.privacy = new WebViewPrivacy(WebViewThirdPartyCookies.Block, undefined, undefined, undefined, ["exempt.org"], "void 0;");
    const stayAsync = async (url: string): Promise<string> => {
      await guard.prepareAsync(guest, url, false);
      await yieldTurn();
      const sent = guest.debugger.sent.length;
      await guard.noteStopAsync(guest, false);
      await yieldTurn();
      await guard.noteStopAsync(guest, false);
      return guest.debugger.methods().slice(sent).join(",");
    };

    await WebViewPrivacyGuardTests.showAsync(guard, guest, WebViewPrivacyGuardTests.PAGE);
    const own = await stayAsync("https://exempt.org/");
    const ownIsActive = guard.absorbs("Network.disable");
    await WebViewPrivacyGuardTests.showAsync(guard, guest, "https://exempt.org/");
    const exempt = await stayAsync(WebViewPrivacyGuardTests.PAGE);
    const sent = guest.debugger.sent.length;
    await guard.noteStopAsync(this.createGuest(), false);

    Assert.areEqual(`Network.enable,Network.setCookieControls,${WebViewPrivacyGuardTests.ADD}`, own);
    Assert.isTrue(ownIsActive);
    Assert.areEqual(`Network.setCookieControls,${WebViewPrivacyGuardTests.REMOVE},Network.disable`, exempt);
    Assert.isFalse(guard.absorbs("Network.disable"));
    Assert.areEqual(sent, guest.debugger.sent.length);
  }

  @TestMethod
  public async readsThePagesOwnSettingsWhenAnotherNavigationStartedBeforeItShowed(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();

    await guard.prepareAsync(guest, WebViewPrivacyGuardTests.PAGE, false);
    await guard.prepareAsync(guest, "https://exempt.org/", false);
    guest.show(WebViewPrivacyGuardTests.PAGE);
    guard.noteNavigation(guest);
    await guard.noteStopAsync(guest, false);

    Assert.isTrue(guard.absorbs("Network.disable"));
  }

  @TestMethod
  public async usesNoScriptForAPageWithoutAnAddressUntilTheFirstRealOne(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    this.privacy = new WebViewPrivacy(undefined, undefined, undefined, undefined, [], "void 0;");

    await guard.prepareAsync(guest, String.empty, false);
    guard.noteNavigation(guest);
    const before = guest.debugger.sent.length;
    await WebViewPrivacyGuardTests.showAsync(guard, guest, WebViewPrivacyGuardTests.PAGE);

    Assert.areEqual(0, before);
    Assert.isTrue(guest.debugger.methods().includes(WebViewPrivacyGuardTests.ADD));
  }

  @TestMethod
  public async logsAScriptThatFailsInAWorkerWithoutItsTextAndLetsTheWorkerRun(): Promise<void> {
    const guard = this.create();
    const guest = this.createGuest();
    this.privacy = new WebViewPrivacy(undefined, undefined, undefined, undefined, [], "void 0;");
    guest.debugger.replies.set("Runtime.evaluate", () => Promise.resolve({ result: {}, exceptionDetails: { text: "Uncaught", exception: { description: "Error: secret" } } }));

    await WebViewPrivacyGuardTests.showAsync(guard, guest, WebViewPrivacyGuardTests.PAGE);
    this.receive(guard, guest, "Target.attachedToTarget", { sessionId: "s", targetInfo: { type: "worker" }, waitingForDebugger: true });
    await Condition.waitAsync(() => this.logs.length > 0);

    Assert.isTrue(guest.debugger.framed.includes("s Runtime.runIfWaitingForDebugger"));
    Assert.areEqual("Web view 1 loads a page without its profile's privacy settings: the profile's script failed in a worker", this.logs.join("|"));
  }

  private static async showAsync(guard: WebViewPrivacyGuard, guest: FakeWebViewContents, url: string, isNetworkEnabled: boolean = false): Promise<void> {
    await guard.prepareAsync(guest, url, isNetworkEnabled);
    guest.show(url);
    guard.noteNavigation(guest);
  }

  private receive(guard: WebViewPrivacyGuard, guest: FakeWebViewContents, method: string, params: object, isPrintHeld: boolean = false): void {
    const printGuard = new WebViewPrintGuard("1", "key-1", (t, signal) => this.clock.waitAsync(t, signal), t => this.logs.push(t), true);
    if (isPrintHeld)
      printGuard.start(guest);
    new WebViewFrameSessions("1", guard, printGuard, t => this.logs.push(t)).receive(guest, method, params, WebViewPrivacyGuardTests.PAGE, String.empty);
  }

  private create(): WebViewPrivacyGuard {
    return new WebViewPrivacyGuard("1", () => this.privacy, (t, signal) => this.clock.waitAsync(t, signal), t => this.logs.push(t));
  }

  private createGuest(): FakeWebViewContents {
    const guest = new FakeWebViewContents(5);
    guest.debugger.replies.set(WebViewPrivacyGuardTests.ADD, () => Promise.resolve({ identifier: "script-1" }));
    return guest;
  }
}
