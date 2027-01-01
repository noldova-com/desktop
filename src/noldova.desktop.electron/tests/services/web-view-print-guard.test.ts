/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate as yieldTurn } from "node:timers/promises";
import { type Context, createContext, runInContext, runInNewContext } from "node:vm";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { Resources } from "../../src/resources.js";
import { WebViewPrintGuard } from "../../src/services/web-view-print-guard.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { FakeMutationObserver } from "../fixtures/fake-mutation-observer.fixture.js";
import { FakePrintDocument } from "../fixtures/fake-print-document.fixture.js";
import { FakePrintElement } from "../fixtures/fake-print-element.fixture.js";
import { FakePrintPress } from "../fixtures/fake-print-press.fixture.js";
import { FakeSubmitEvent } from "../fixtures/fake-submit-event.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewPrintGuardTests {
  private static readonly ADD: string = "Page.addScriptToEvaluateOnNewDocument";
  private static readonly REMOVE: string = "Page.removeScriptToEvaluateOnNewDocument";
  private static readonly LIMIT: number = 2000;
  private static readonly LATE: string = "Web view 1 has a page without its print rule: the engine did not answer in time";

  private readonly clock: FakeClock = new FakeClock();
  private readonly logs: string[] = [];
  private readonly guard: WebViewPrintGuard = new WebViewPrintGuard("1", "key-1", (t, signal) => this.clock.waitAsync(t, signal), t => this.logs.push(t), true);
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
  public async givesThePageAndItsFramesTheVideoButtonOnlyWhenAskedTo(): Promise<void> {
    const counts: number[] = [];
    for (const hasButton of [false, true]) {
      const guard = new WebViewPrintGuard("1", "key-1", (t, signal) => this.clock.waitAsync(t, signal), t => this.logs.push(t), true, hasButton);
      this.guest.debugger.sent.length = 0;
      guard.start(this.guest);
      guard.startFrame(this.guest, "frame-1", "https://www.example.com/a");
      await yieldTurn();
      counts.push(this.guest.debugger.sent.filter(t => String(Reflect.get(t.params, "source")).includes("noldovaHideVideoButton = hideButton")).length);
    }

    Assert.areEqual("0,2", counts.join(","));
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

    const isHeld = await this.guard.setControlledAsync(true);

    Assert.isTrue(isHeld);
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
  public async keepsSecurityKeysFromAPageAndItsPopUpsInTheEngineWhileAnAgentControlsThem(): Promise<void> {
    const [popUp, late, closed] = [new FakeWebViewContents(6), new FakeWebViewContents(7), new FakeWebViewContents(8)];
    this.guard.start(this.guest);
    this.guard.openPopUp("1's pop-up", "key-2").start(popUp);
    const ended = this.guard.openPopUp("1's pop-up", "key-3");
    ended.start(closed);
    this.guard.closePopUp(ended);
    const keys = (contents: FakeWebViewContents): string => contents.debugger.methods().filter(t => t.startsWith("WebAuthn.")).join(",");
    const rules = (contents: FakeWebViewContents): number => contents.debugger.sent.filter(t => String(Reflect.get(t.params, "source")).includes("\"isControlled\":true")).length;
    const before = [this.guest, popUp].map(keys).join(String.empty);

    const isHeld = await this.guard.setControlledAsync(true);
    this.guard.openPopUp("1's pop-up", "key-4").start(late);
    const whileControlled = [this.guest, popUp, late, closed].map(t => `${keys(t)} ${rules(t)}`).join("|");
    await this.guard.setControlledAsync(false);

    Assert.isTrue(isHeld);
    Assert.areEqual(String.empty, before);
    Assert.areEqual("WebAuthn.enable 1|WebAuthn.enable 1|WebAuthn.enable 1| 0", whileControlled);
    Assert.areEqual("WebAuthn.enable,WebAuthn.disable|WebAuthn.enable,WebAuthn.disable|WebAuthn.enable,WebAuthn.disable|", [this.guest, popUp, late, closed].map(keys).join("|"));
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async givesNoAgentThePageWhenTheEngineDoesntKeepSecurityKeysFromItOrItsPopUp(isPopUps: boolean): Promise<void> {
    const popUp = new FakeWebViewContents(6);
    this.guard.start(this.guest);
    const window = this.guard.openPopUp("1's pop-up", "key-2");
    window.start(popUp);
    (isPopUps ? popUp : this.guest).debugger.replies.set("WebAuthn.enable", () => Promise.reject(new Error("No keys")));

    const isHeld = await this.guard.setControlledAsync(true);
    window.reset();
    const isHeldWithoutPopUp = await this.guard.setControlledAsync(true);

    Assert.areEqual(`false,${String(isPopUps)}`, [isHeld, isHeldWithoutPopUp].join(","));
    Assert.isTrue(this.logs.length > 0 && this.logs.every(t => t.includes("No keys")));
  }

  @TestMethod
  public async givesNoAgentThePageWhenTheEngineRefusesTheNewJudgeAndKeepsTheEarlierOneUntilTheNextIsIn(): Promise<void> {
    this.guard.start(this.guest);
    await yieldTurn();
    const answer = this.guest.debugger.replies.get(WebViewPrintGuardTests.ADD);
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => Promise.reject(new Error("refused")));
    const isRefusedHeld = await this.guard.setControlledAsync(true);
    const asked = this.rules().split("|").slice(-2).join("|");
    const kept = this.guest.debugger.methods().filter(t => t === WebViewPrintGuardTests.REMOVE).length;
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => answer?.({}) ?? Promise.resolve({}));
    this.guest.debugger.replies.set(WebViewPrintGuardTests.REMOVE, () => Promise.reject(new Error("not removed")));

    const isHeld = await this.guard.setControlledAsync(true);
    await yieldTurn();

    Assert.areEqual("false,true", [isRefusedHeld, isHeld].join(","));
    Assert.areEqual([true, false].map(isControlled => JSON.stringify({ isControlled, host: null, suffix: null })).join("|"), asked);
    Assert.areEqual(0, kept);
    Assert.areEqual(JSON.stringify({ method: WebViewPrintGuardTests.REMOVE, params: { identifier: "2" } }), JSON.stringify(this.guest.debugger.sent.at(-1)));
    Assert.areEqual([WebViewPrintGuardTests.reason("refused"), WebViewPrintGuardTests.reason("refused"), WebViewPrintGuardTests.reason("not removed")].join("|"), this.logs.join("|"));
  }

  @TestMethod
  public async givesNoAgentAPageThatDoesntAnswerWithinItsLimitAndSaysNothingOfAFrameThatHasGone(): Promise<void> {
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => new Promise(() => undefined));
    this.guard.start(this.guest);
    const page = this.guard.setControlledAsync(true);
    this.clock.advance(WebViewPrintGuardTests.LIMIT);
    const isHeld = await page;
    const late = this.logs.splice(0).join("|");
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => Promise.reject(new Error("Session with given id not found.")));

    this.guard.startFrame(this.guest, "frame-1", "https://example.com/");
    await yieldTurn();

    Assert.isFalse(isHeld);
    Assert.areEqual(`${WebViewPrintGuardTests.LATE}: the page's wrapper, asked N ms ago, the page's rule, asked N ms ago, the page's rule, asked N ms ago`, WebViewPrintGuardTests.withoutTimes(late));
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  @TestData("refused", false)
  @TestData("Session with given id not found.", true)
  public async givesAnAgentThePageOnlyWhenEveryFrameThatIsStillThereTookTheRule(failure: string, isGiven: boolean): Promise<void> {
    this.guard.start(this.guest);
    this.guard.startFrame(this.guest, "frame-1", "https://example.com/");
    await yieldTurn();
    const answer = this.guest.debugger.replies.get(WebViewPrintGuardTests.ADD);
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, params => String(Reflect.get(params, "source")).includes("\"host\":null")
      ? answer?.(params) ?? Promise.resolve({}) : Promise.reject(new Error(failure)));

    const isHeld = await this.guard.setControlledAsync(true);
    await yieldTurn();

    Assert.areEqual(isGiven, isHeld);
    Assert.areEqual(isGiven, this.rules().split("|").at(-1)?.includes("\"isControlled\":true"));
  }

  @TestMethod
  public async givesAnAgentThePageWhenAFrameAttachesWhileTheCallWaitsAndLeavesThatFrameToItsOwnRule(): Promise<void> {
    this.guard.start(this.guest);
    await yieldTurn();
    const held = Promise.withResolvers<unknown>();
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => held.promise);

    const asked = this.guard.setControlledAsync(true);
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => Promise.reject(new Error("refused")));
    this.guard.startFrame(this.guest, "frame-1", "https://ads.test/");
    held.resolve({ identifier: "9" });
    const isHeld = await asked;

    Assert.isTrue(isHeld);
    Assert.isTrue(this.guard.isAgents);
    Assert.isFalse(await this.guard.isInPlaceAsync(this.guest, "frame-1"));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async givesAnAgentAPageThatWaitsForItsNextPageAndOwesItTheRuleUntilTheEngineTakesIt(isLeavingFirst: boolean): Promise<void> {
    const added = Promise.withResolvers<unknown>();
    this.guard.start(this.guest);
    await yieldTurn();
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => added.promise);

    if (isLeavingFirst)
      this.guard.noteLeave(7);
    const asked = this.guard.setControlledAsync(true);
    if (!isLeavingFirst)
      this.guard.noteLeave(7);
    const isHeld = await asked;
    const isAgainHeld = await this.guard.setControlledAsync(true);
    const before = this.guard.isOwed;
    added.resolve({ identifier: "9" });
    await yieldTurn();

    Assert.areEqual("true,true,true,false", [isHeld, isAgainHeld, before, this.guard.isOwed].join(","));
    Assert.isTrue(await this.guard.coversNextPageAsync(this.guest));
    Assert.areEqual(String.empty, this.logs.join("|"));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public async saysAtOnceThatTheNextPageLacksTheRuleOwedByATakeAskedJustBeforeThePageLeft(): Promise<void> {
    this.guard.start(this.guest);
    await yieldTurn();
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => new Promise(() => undefined));

    const asked = this.guard.setControlledAsync(true);
    await yieldTurn();
    this.guard.noteLeave(7);
    const isHeld = await asked;
    this.guard.endLeave(7);
    const waits = this.clock.pending;
    const covers = await this.guard.coversNextPageAsync(this.guest);

    Assert.areEqual("true,false", [isHeld, covers].join(","));
    Assert.areEqual(waits, this.clock.pending);
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  public async saysAtOnceThatTheNextPageLacksARuleAskedForWhileItLoadedUnlessThePageKeepsAStricterOne(): Promise<void> {
    this.guard.start(this.guest);
    await yieldTurn();
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => new Promise(() => undefined));
    this.guard.noteLeave(7);

    await this.guard.setControlledAsync(true);
    this.guard.endLeave(7);
    const isTaken = await this.guard.coversNextPageAsync(this.guest);
    this.guard.noteLeave(8);
    await this.guard.setControlledAsync(false);
    const isLetGo = await this.guard.coversNextPageAsync(this.guest);

    Assert.areEqual("false,true,false", [isTaken, isLetGo, this.guard.isOwed].join(","));
    Assert.isFalse(await this.guard.coversNextPageAsync(new FakeWebViewContents(99)));
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  @TestData(7, false)
  @TestData(null, false)
  @TestData(6, true)
  public async waitsForTheRuleAgainOnceThePagesOwnRequestHasItsAnswer(ended: number | null, isGiven: boolean): Promise<void> {
    this.guard.start(this.guest);
    await yieldTurn();
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => new Promise(() => undefined));
    this.guard.noteLeave(7);
    this.guard.endLeave(ended);

    const asked = this.guard.setControlledAsync(true);
    await yieldTurn();
    this.clock.advance(WebViewPrintGuardTests.LIMIT);

    Assert.areEqual(isGiven, await asked);
    Assert.areEqual(isGiven, this.guard.isOwed);
  }

  @TestMethod
  public async givesNoAgentAPageWhoseSessionEndsWhileItWaitsAndStartsTheNextOneAsThePersons(): Promise<void> {
    this.guard.start(this.guest);

    const asked = this.guard.setControlledAsync(true);
    this.guard.reset();
    const isHeld = await asked;
    this.guard.start(this.guest);
    await yieldTurn();

    Assert.isFalse(isHeld);
    Assert.areEqual(JSON.stringify({ isControlled: false, host: null, suffix: null }), this.rules().split("|").at(-1));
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
  public async isInPlaceOnlyOnceTheEngineTookBothScriptsAndWaitsForItNoLongerThanOnce(): Promise<void> {
    const answers: PromiseWithResolvers<unknown>[] = [];
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => {
      const answer = Promise.withResolvers<unknown>();
      answers.push(answer);
      return answer.promise;
    });
    const unknown = await this.guard.isInPlaceAsync(this.guest);
    this.guard.start(this.guest);

    const asked = this.guard.isInPlaceAsync(this.guest);
    this.clock.advance(WebViewPrintGuardTests.LIMIT);
    const late = await asked;
    const again = await this.guard.isInPlaceAsync(this.guest);
    const waits = this.clock.waits.length;
    answers[1]?.resolve({ identifier: "2" });
    await yieldTurn();
    const half = await this.guard.isInPlaceAsync(this.guest);
    answers[0]?.resolve({ identifier: "1" });
    await yieldTurn();

    Assert.areEqual("false,false,false,false", [unknown, late, again, half].join(","));
    Assert.areEqual(1, waits);
    Assert.isTrue(await this.guard.isInPlaceAsync(this.guest));
    Assert.isFalse(await this.guard.isInPlaceAsync(new FakeWebViewContents(99)));
  }

  @TestMethod
  @TestData(0, "wrapper")
  @TestData(1, "rule")
  public async namesTheAnswerOfAFrameThatIsMissingAndSaysWhenItComesAfterAll(missing: number, name: string): Promise<void> {
    this.guard.start(this.guest);
    const answer = Promise.withResolvers<unknown>();
    let count = 0;
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => {
      count += 1;
      return count - 1 === missing ? answer.promise : Promise.resolve({ identifier: "9" });
    });
    this.guard.startFrame(this.guest, "frame-1", "https://example.com/");
    await yieldTurn();

    const asked = this.guard.isInPlaceAsync(this.guest, "frame-1");
    this.clock.advance(WebViewPrintGuardTests.LIMIT);
    await asked;
    const late = this.logs.splice(0).join("|");
    answer.resolve({ identifier: "10" });
    await yieldTurn();

    Assert.areEqual(`${WebViewPrintGuardTests.LATE}: the frame's ${name}, asked N ms ago`, WebViewPrintGuardTests.withoutTimes(late));
    Assert.areEqual(`Web view 1 got the engine's late answer for the frame's print ${name} after N ms`, WebViewPrintGuardTests.withoutTimes(this.logs.join("|")));
  }

  @TestMethod
  @TestData(null, "page")
  @TestData("frame-1", "frame")
  public async saysThatTheSessionHasGoneWhenALateAnswerSaysSo(session: string | null, owner: string): Promise<void> {
    if (!Object.isNull(session)) {
      this.guard.start(this.guest);
      await yieldTurn();
    }
    const answer = Promise.withResolvers<unknown>();
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => answer.promise);
    if (Object.isNull(session))
      this.guard.start(this.guest);
    else
      this.guard.startFrame(this.guest, session, "https://example.com/");

    const asked = this.guard.isInPlaceAsync(this.guest, session);
    this.clock.advance(WebViewPrintGuardTests.LIMIT);
    await asked;
    this.logs.length = 0;
    answer.reject(new Error("Session with given id not found."));
    await yieldTurn();

    Assert.areEqual(["wrapper", "rule"].map(t => `Web view 1 lost the ${owner}'s session N ms after it asked for its print ${t}: Error: Session with given id not found.`).join("|"),
      WebViewPrintGuardTests.withoutTimes(this.logs.join("|")));
  }

  @TestMethod
  @TestData(0)
  @TestData(1)
  public async isNotInPlaceWhenTheEngineRefusesEitherScript(refused: number): Promise<void> {
    let count = 0;
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => {
      count += 1;
      return count - 1 === refused ? Promise.reject(new Error("refused")) : Promise.resolve({});
    });
    this.guard.start(this.guest);

    Assert.isFalse(await this.guard.isInPlaceAsync(this.guest));
    Assert.areEqual(WebViewPrintGuardTests.reason("refused"), this.logs.join("|"));
  }

  @TestMethod
  public async isInPlaceAgainOnlyWithTheNewestJudgeWhenAnEarlierOneIsAnsweredLater(): Promise<void> {
    this.guard.start(this.guest);
    await yieldTurn();
    const answer = Promise.withResolvers<unknown>();
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => answer.promise);

    const first = this.guard.setControlledAsync(true);
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => Promise.reject(new Error("refused")));
    const second = this.guard.setControlledAsync(false);
    answer.resolve({ identifier: "3" });
    await Promise.all([first, second]);

    Assert.isFalse(await this.guard.isInPlaceAsync(this.guest));
  }

  @TestMethod
  @TestData(false, "content-security-policy")
  @TestData(true, "Content-Security-Policy")
  public takesOnlyThePagesDialogsAndKeepsItsHeaders(hasPolicy: boolean, name: string): void {
    const headers: Record<string, string[]> = hasPolicy ? { "Content-Security-Policy": ["img-src 'self'"], Age: ["1"] } : { Age: ["1"] };

    const changed = WebViewPrintGuard.withoutDialogs(headers);

    const added = changed[name]?.at(-1) ?? String.empty;
    Assert.isTrue(added.startsWith("sandbox ") && added.includes("allow-scripts") && added.includes("allow-same-origin") && !added.includes("allow-modals"));
    Assert.areEqual(JSON.stringify({ ...headers, [name]: [...headers[name] ?? [], added] }), JSON.stringify(changed));
  }

  @TestMethod
  public letsThePagePrintOnlyOnceTheHostsJudgeAnswersAndAgainAfterTheScriptsRunASecondTime(): void {
    const document = new FakePrintDocument();
    let shown = 0;
    const page: Record<string, unknown> = {
      document, visualViewport: new EventTarget(), Document: FakePrintDocument, Element: FakePrintElement, EventTarget, Event, MouseEvent: FakePrintPress, URL, origin: "https://example.com",
      ...WebViewPrintGuardTests.createVideoGlobals(),
      navigator: { userActivation: { hasBeenActive: false } }, console, print: () => {
        shown += 1;
      }
    };
    const execCommand = Object.getOwnPropertyDescriptor(FakePrintDocument.prototype, "execCommand");
    try {
      runInNewContext(Resources.formatPrintWrapScript("key-1", true), page);
      runInNewContext("print()", page);
      const isRun = document.execCommand("print");
      const before = shown;
      runInNewContext("const { MouseEvent: Press } = globalThis; var learned = []; globalThis.MouseEvent = class extends Press { constructor(...values) { super(...values); learned.push(values[0]); } }", page);
      runInNewContext(Resources.formatPrintJudgeScript("key-1", false, null, null, true), page);
      runInNewContext("print()", page);
      runInNewContext(Resources.formatPrintWrapScript("key-1", true), page);
      runInNewContext(Resources.formatPrintJudgeScript("key-1", false, null, null, true), page);
      runInNewContext("print()", page);
      runInNewContext(Resources.formatPrintJudgeScript("key-1", true, null, null, true), page);
      runInNewContext("var ports = []; visualViewport.addEventListener('key-1', t => ports.push(t)); visualViewport.dispatchEvent(new Event('key-1.ask')); print()", page);

      Assert.areEqual("0 0", runInNewContext("`${learned.length} ${ports.length}`", page));
      Assert.isFalse(isRun);
      Assert.areEqual(0, before);
      Assert.areEqual(2, shown);
      Assert.isFalse(document.execCommand("print"));
      Assert.isTrue(document.execCommand("copy"));
      Assert.areEqual("copy", document.commands.join(","));
    }
    finally {
      Object.defineProperty(FakePrintDocument.prototype, "execCommand", execCommand ?? {});
    }
  }

  @TestMethod
  public refusesAPrintAskedOutOfSightAtOnceAlsoWhileThePageLoads(): void {
    const document = new FakePrintDocument();
    document.isHidden = true;
    document.isLoading = true;
    const texts: unknown[] = [];
    let shown = 0;
    const page = createContext({
      document, visualViewport: new EventTarget(), Document: FakePrintDocument, Element: FakePrintElement, EventTarget, Event, MouseEvent: FakePrintPress, URL, origin: "https://example.com",
      ...WebViewPrintGuardTests.createVideoGlobals(),
      navigator: { userActivation: { hasBeenActive: true } }, console: { warn: (t: unknown) => texts.push(t) }, print: () => {
        shown += 1;
      }
    });
    runInContext(Resources.formatPrintWrapScript("key-1", true), page);
    runInContext(Resources.formatPrintJudgeScript("key-1", false, null, null, true), page);

    runInContext("print()", page);

    Assert.areEqual(Resources.printRefusedText, texts.join("|"));
    Assert.areEqual(0, shown);
  }

  @TestMethod
  public passesAPromptToTheEnginesOwnAndItsAnswerBackWhateverThePageDidToTheMethodsItUses(): void {
    const document = new FakePrintDocument();
    const asked: string[] = [];
    const answers: (string | null)[] = ["Ideas", String.empty, null, "Ideas"];
    const shared = { document, visualViewport: new EventTarget(), EventTarget, Event, MouseEvent: FakePrintPress, URL, origin: "https://example.com", console, navigator: { userActivation: { hasBeenActive: false } } };
    const page = createContext({ ...shared, ...WebViewPrintGuardTests.createVideoGlobals(), Document: FakePrintDocument, Element: FakePrintElement, print: () => undefined });
    const host = createContext({ ...shared, ...WebViewPrintGuardTests.createVideoGlobals(), prompt: (text: string, preset: string) => {
      asked.push(`${text}|${preset}`);
      return answers.shift() ?? null;
    } });
    runInContext(Resources.formatPrintWrapScript("key-1", true), page);
    const early: unknown = runInContext("prompt('early')", page);
    runInContext(Resources.formatPrintJudgeScript("key-1", false, null, null, true), host);
    runInContext("Reflect.apply = () => 'learned'; Element = null; Event = null; EventTarget = null", page);
    const given: unknown[] = ["prompt('Name?', 'Untitled')", "prompt(1)", "prompt(null, undefined)", "prompt()", "prompt()"].map((t): unknown => runInContext(t, page));

    Assert.areEqual(JSON.stringify([null, "Ideas", String.empty, null, "Ideas", null]), JSON.stringify([early, ...given]));
    Assert.areEqual("Name?|Untitled,1|,null|,|,|", asked.join(","));
  }

  @TestMethod
  public async removesNothingWhenTheEngineGaveTheEarlierJudgeNoName(): Promise<void> {
    this.guest.debugger.replies.set(WebViewPrintGuardTests.ADD, () => Promise.resolve({}));
    this.guard.start(this.guest);

    await this.guard.setControlledAsync(true);

    Assert.areEqual(3, this.guest.debugger.methods().filter(t => t === WebViewPrintGuardTests.ADD).length);
    Assert.isFalse(this.guest.debugger.methods().includes(WebViewPrintGuardTests.REMOVE));
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  @TestData("https://www.example.com", false, false, false, false)
  @TestData("https://other.example.com", false, false, false, false)
  @TestData("https://notexample.com", false, false, false, true)
  @TestData("https://example.com.ads.test", false, false, false, true)
  @TestData("null", false, false, false, true)
  @TestData("https://ads.test", true, false, false, false)
  @TestData("https://www.example.com", true, true, false, true)
  @TestData("https://www.example.com", false, false, true, true)
  @TestData("https://www.example.com", true, false, true, true)
  @TestData("https://ads.test", true, false, true, true)
  public refusesAFrameOfAnotherSiteWithoutAPressInItAndEveryFrameOfAControlledPageOrOfOneOutOfSight(origin: string, isPressed: boolean, isControlled: boolean, isHidden: boolean, isRefused: boolean): void {
    const document = new FakePrintDocument();
    document.isHidden = isHidden;
    const visualViewport = new EventTarget();
    const port = document.createElement();
    const texts: unknown[] = [];
    visualViewport.addEventListener("key-1.ask", () => visualViewport.dispatchEvent(Object.assign(new Event("key-1"), { relatedTarget: port })));

    runInNewContext(Resources.formatPrintJudgeScript("key-1", isControlled, "www.example.com", ".example.com", true),
      { document, visualViewport, origin, navigator: { userActivation: { hasBeenActive: isPressed } }, console: { warn: (t: unknown) => texts.push(t) }, EventTarget, Event, URL, ...WebViewPrintGuardTests.createVideoGlobals() });
    const isAllowed = !port.dispatchEvent(new Event("key-1", { cancelable: true }));

    Assert.areEqual(isRefused, !isAllowed);
    Assert.areEqual(isRefused ? Resources.printRefusedText : String.empty, texts.join("|"));
  }

  @TestMethod
  @TestData("chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai", true, true)
  @TestData("chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai", false, false)
  @TestData("https://www.example.com", true, false)
  public putsThePdfViewerAwayOnceAnAgentControlsThePage(origin: string, isControlled: boolean, isAway: boolean): void {
    let count = 0;
    const document = Object.assign(new EventTarget(), { documentElement: { remove: (): void => void (count += 1) } });
    const page = createContext({ document, visualViewport: new EventTarget(), origin, console, EventTarget, Event, URL, ...WebViewPrintGuardTests.createVideoGlobals() });

    runInContext(Resources.formatPrintJudgeScript("key-1", false, null, null, true), page);
    const before = count;
    runInContext(Resources.formatPrintJudgeScript("key-1", isControlled, null, null, true), page);

    Assert.areEqual(0, before);
    Assert.areEqual(isAway ? 1 : 0, count);
  }

  @TestMethod
  public takesAPdfViewerThatHasNoDocumentYet(): void {
    const page = createContext({
      document: Object.assign(new EventTarget(), { documentElement: null }), visualViewport: new EventTarget(), origin: "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai", console, EventTarget, Event, URL,
      ...WebViewPrintGuardTests.createVideoGlobals()
    });

    runInContext(Resources.formatPrintJudgeScript("key-1", true, null, null, true), page);

    Assert.areEqual("true", String(runInContext("noldovaPrintRule.isControlled", page)));
  }

  @TestMethod
  @TestData(true, "|open https://example.com/ _blank noopener")
  @TestData(false, "")
  public async savesWhatThePdfViewerWritesAsADownloadAndOpensItsNewTabsAsAPageDoes(hasTabs: boolean, opened: string): Promise<void> {
    const steps: string[] = [];
    const chrome: Record<string, object> = {};
    const link = { href: String.empty, download: String.empty, click: (): void => void steps.push(`click ${link.download} ${link.href}`) };
    const page: Context = createContext({
      origin: "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai", document: { createElement: () => link }, chrome,
      addEventListener: (name: string, listener: () => void) => page[name] = listener,
      open: (...values: readonly string[]) => steps.push(`open ${values.join(" ")}`),
      Blob: class {
        public readonly text: string;

        public constructor(parts: readonly string[]) {
          this.text = parts.join("+");
        }

        public arrayBuffer(): Promise<ArrayBuffer> {
          return new Blob([this.text]).arrayBuffer();
        }
      },
      TextDecoder, TextEncoder, crypto,
      URL: { createObjectURL: (t: { readonly text: string }) => `blob:${t.text}`, revokeObjectURL: (t: string) => steps.push(`revoke ${t}`) }
    });

    runInContext(Resources.formatPdfViewerScript(), page);
    await runInContext(`(async () => {
      const file = await (await showSaveFilePicker({ suggestedName: "form.pdf" })).createWritable();
      await file.write("one");
      await file.write("two");
      await file.close();
      await (await showSaveFilePicker({ suggestedName: "unwritten.pdf" })).createWritable();
    })()`, page);
    if (hasTabs)
      chrome["tabs"] = {};
    runInContext("load(); chrome.tabs?.create({ url: \"https://example.com/\", active: true })", page);

    Assert.areEqual(`click form.pdf blob:one+two|revoke blob:one+two${opened}`, steps.join("|"));
  }

  @TestMethod
  public async tellsAPdfsUnsavedChangesFromASavedPdfByItsContentWithoutItsIdentifier(): Promise<void> {
    const controller = {
      text: "form /ID[<01><02>] end",
      getSelectedText: () => {
        steps.shift()?.();
        return Promise.resolve();
      },
      save: () => Promise.resolve({ dataToSave: new TextEncoder().encode(controller.text) })
    };
    const viewer = { documentDimensions: null, formFieldFocus_: "text", hasEdits_: false, hasUnsavedEdits_: false, pluginController_: controller };
    const steps: (() => void)[] = [];
    const shown: (typeof viewer | null)[] = [null];
    const page = createContext({
      origin: "chrome-extension://mhjfbmdgcfjbbpaeojofohoefgiehjai", addEventListener: () => undefined, Blob, TextDecoder, TextEncoder, crypto,
      document: { querySelector: () => shown.at(-1), createElement: () => ({ click: () => undefined }) },
      URL: { createObjectURL: () => "blob:1", revokeObjectURL: () => undefined }
    });
    const answers: string[] = [];
    const ask = async (): Promise<unknown> => answers.push(String(await runInContext(Resources.unsavedPdfExpression, page)));
    runInContext(Resources.formatPdfViewerScript(), page);

    await ask();
    shown.push(viewer);
    await ask();
    Object.assign(viewer, { documentDimensions: {} });
    await ask();
    viewer.formFieldFocus_ = "none";
    await ask();
    steps.push(() => viewer.hasUnsavedEdits_ = true);
    await ask();
    Object.assign(viewer, { hasEdits_: true, hasUnsavedEdits_: false });
    await ask();
    await runInContext(`(async () => {
      const file = await (await showSaveFilePicker({ suggestedName: "form.pdf" })).createWritable();
      await file.write("form /ID[(a\\\\)]b)<03>] end");
      await file.close();
    })()`, page);
    await ask();
    controller.text = "other /ID[<01><04>] end";
    await ask();
    controller.text = "form /ID[<01><05>] end";
    viewer.hasUnsavedEdits_ = true;
    await ask();

    Assert.areEqual("false,false,true,false,true,true,false,true,true", answers.join(","));
  }

  @TestMethod
  public leavesThePickerOfEveryOtherPageAlone(): void {
    const page = createContext({ origin: "https://example.com", showSaveFilePicker: "engine's" });

    runInContext(Resources.formatPdfViewerScript(), page);

    Assert.areEqual("engine's", runInContext("showSaveFilePicker", page));
  }

  private static createVideoGlobals(): object {
    return { HTMLVideoElement: { prototype: { requestPictureInPicture: () => undefined } }, SubmitEvent: FakeSubmitEvent, DOMException, MutationObserver: FakeMutationObserver, addEventListener: () => undefined };
  }

  private rules(): string {
    return this.guest.debugger.sent.map(t => /noldovaPrintRule = (?<rule>.+);/u.exec(String(Reflect.get(t.params, "source")))?.groups?.["rule"] ?? String.empty)
      .filter(t => t.length > 0).join("|");
  }

  private static withoutTimes(text: string): string {
    return text.replaceAll(/\d+ ms/gu, "N ms");
  }

  private static reason(text: string): string {
    return `Web view 1 has a page without its print rule: Error: ${text}`;
  }
}
