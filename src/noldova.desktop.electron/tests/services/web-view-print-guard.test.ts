/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate as yieldTurn } from "node:timers/promises";
import { runInNewContext } from "node:vm";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { Resources } from "../../src/resources.js";
import { WebViewPrintGuard } from "../../src/services/web-view-print-guard.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewPrintGuardTests {
  private static readonly ADD: string = "Page.addScriptToEvaluateOnNewDocument";
  private static readonly REMOVE: string = "Page.removeScriptToEvaluateOnNewDocument";
  private static readonly LIMIT: number = 2000;

  private readonly clock: FakeClock = new FakeClock();
  private readonly logs: string[] = [];
  private readonly guard: WebViewPrintGuard = new WebViewPrintGuard("1", "key-1", (t, signal) => this.clock.waitAsync(t, signal), t => this.logs.push(t));
  private readonly guest: FakeWebViewContents = new FakeWebViewContents(5);
  private added: number = 0;

  public constructor() {
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => {
      this.added += 1;
      return Promise.resolve({ identifier: String(this.added) });
    });
  }

  @TestMethod
  public async addsItsTwoScriptsToThePageAndOnlyTheJudgeInAWorldOfItsOwn(): Promise<void> {
    this.guard.start(this.guest);
    await yieldTurn();

    Assert.areEqual("null runImmediately,noldova.prints runImmediately", this.guest.debugger.sent
      .map(t => `${String(Reflect.get(t.params, "worldName") ?? null)} ${Reflect.get(t.params, "runImmediately") === true ? "runImmediately" : String.empty}`).join(","));
    Assert.isTrue(this.guest.debugger.sent.every(t => String(Reflect.get(t.params, "source")).includes("\"key-1\"")));
    Assert.areEqual(String.empty, this.logs.join("|"));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public async tellsThePageAndEachFrameThatAnAgentTookItAndRemovesTheirEarlierJudges(): Promise<void> {
    this.guard.start(this.guest);
    this.guard.startFrame(this.guest, "frame-1", "https://www.example.com/a");
    this.guard.startFrame(this.guest, "frame-2", "http://10.0.0.1/");
    this.guard.endFrame("frame-2");
    await yieldTurn();
    const before = this.rules();
    this.guest.debugger.sent.length = 0;
    this.guest.debugger.framed.length = 0;

    await this.guard.setControlledAsync(true);

    const rule = (isControlled: boolean, host: string | null, suffix: string | null): string => JSON.stringify({ isControlled, host, suffix });
    Assert.areEqual([rule(false, null, null), rule(false, "www.example.com", ".example.com"), rule(false, "10.0.0.1", null)].join("|"), before);
    Assert.areEqual([rule(true, null, null), rule(true, "www.example.com", ".example.com")].join("|"), this.rules());
    Assert.areEqual("2,4", this.guest.debugger.sent.filter(t => t.method === WebViewPrintGuardTests.REMOVE).map(t => String(Reflect.get(t.params, "identifier"))).join(","));
    Assert.areEqual(`frame-1 ${WebViewPrintGuardTests.ADD},frame-1 ${WebViewPrintGuardTests.REMOVE}`, this.guest.debugger.framed.join(","));
  }

  @TestMethod
  public async givesAPageAttachedLaterTheRuleThatHoldsAndLeavesAnotherPagesFramesAlone(): Promise<void> {
    await this.guard.setControlledAsync(true);
    const before = this.guest.debugger.sent.length;

    this.guard.start(this.guest);
    this.guard.startFrame(new FakeWebViewContents(6), "frame-1", "https://example.com/");
    await yieldTurn();
    const started = this.rules();
    this.guard.reset();
    await this.guard.setControlledAsync(false);

    Assert.areEqual(0, before);
    Assert.areEqual(JSON.stringify({ isControlled: true, host: null, suffix: null }), started);
    Assert.areEqual(started, this.rules());
  }

  @TestMethod
  public async keepsTheEarlierJudgeWhenTheEngineRefusesTheNewOneAndRemovesItOnceTheNextIsIn(): Promise<void> {
    this.guard.start(this.guest);
    await yieldTurn();
    const answer = this.guest.debugger.replies.get(WebViewPrintGuardTests.ADD);
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => Promise.reject(new Error("refused")));
    await this.guard.setControlledAsync(true);
    const kept = this.guest.debugger.methods().filter(t => t === WebViewPrintGuardTests.REMOVE).length;
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => answer?.({}) ?? Promise.resolve({}));
    this.guest.debugger.replies.set(WebViewPrintGuardTests.REMOVE, () => Promise.reject(new Error("not removed")));

    await this.guard.setControlledAsync(true);
    await yieldTurn();

    Assert.areEqual(0, kept);
    Assert.areEqual(JSON.stringify({ method: WebViewPrintGuardTests.REMOVE, params: { identifier: "2" } }), JSON.stringify(this.guest.debugger.sent.at(-1)));
    Assert.areEqual([WebViewPrintGuardTests.reason("refused"), WebViewPrintGuardTests.reason("not removed")].join("|"), this.logs.join("|"));
  }

  @TestMethod
  public async goesOnWithoutAnAnswerAfterItsLimitAndSaysNothingOfAFrameThatHasGone(): Promise<void> {
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => new Promise(() => undefined));
    this.guard.start(this.guest);
    const page = this.guard.setControlledAsync(true);
    this.clock.advance(WebViewPrintGuardTests.LIMIT);
    await page;
    const late = this.logs.splice(0).join("|");
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => Promise.reject(new Error("Session with given id not found.")));

    this.guard.startFrame(this.guest, "frame-1", "https://example.com/");
    await yieldTurn();

    Assert.areEqual("Web view 1 may open the print dialog where it should be held back: the engine did not answer in time", late);
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  public async waitsForNoAnswerForAPageItDoesntHold(): Promise<void> {
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => new Promise(() => undefined));
    this.guard.start(this.guest);

    await this.guard.settleAsync(new FakeWebViewContents(99));

    Assert.areEqual(0, this.clock.waits.length);
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  public async removesNothingWhenTheEngineGaveTheEarlierJudgeNoName(): Promise<void> {
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => Promise.resolve({}));
    this.guard.start(this.guest);

    await this.guard.setControlledAsync(true);

    Assert.areEqual(3, this.guest.debugger.sent.length);
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  @TestData("https://www.example.com", false, false, false)
  @TestData("https://other.example.com", false, false, false)
  @TestData("https://notexample.com", false, false, true)
  @TestData("https://example.com.ads.test", false, false, true)
  @TestData("null", false, false, true)
  @TestData("https://ads.test", true, false, false)
  @TestData("https://www.example.com", true, true, true)
  public refusesAFrameOfAnotherSiteWithoutAPressInItAndEveryFrameOfAControlledPage(origin: string, isPressed: boolean, isControlled: boolean, isRefused: boolean): void {
    const document = new EventTarget();
    const port = new EventTarget();
    const texts: unknown[] = [];
    document.addEventListener("key-1.ask", () => document.dispatchEvent(Object.assign(new Event("key-1"), { relatedTarget: port })));

    runInNewContext(Resources.formatPrintJudgeScript("key-1", isControlled, "www.example.com", ".example.com"),
      { document, origin, navigator: { userActivation: { hasBeenActive: isPressed } }, console: { warn: (t: unknown) => texts.push(t) }, EventTarget, Event, URL });
    const isAllowed = port.dispatchEvent(new Event("key-1", { cancelable: true }));

    Assert.areEqual(isRefused, !isAllowed);
    Assert.areEqual(isRefused ? Resources.printRefusedText : String.empty, texts.join("|"));
  }

  private rules(): string {
    return this.guest.debugger.sent.map(t => /noldovaPrintRule = (?<rule>.+);/u.exec(String(Reflect.get(t.params, "source")))?.groups?.["rule"] ?? String.empty)
      .filter(t => t.length > 0).join("|");
  }

  private static reason(text: string): string {
    return `Web view 1 may open the print dialog where it should be held back: Error: ${text}`;
  }
}
