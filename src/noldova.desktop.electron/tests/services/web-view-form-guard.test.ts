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

import type { IWebViewRequest } from "../../src/interfaces/i-web-view-request.js";
import { WebViewHistory } from "../../src/models/web-view-history.js";
import { WebViewSavedSession } from "../../src/models/web-view-saved-session.js";
import { WebViewFormGuard } from "../../src/services/web-view-form-guard.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { FakeFormFrame } from "../fixtures/fake-form-frame.fixture.js";
import { FakeFormPage } from "../fixtures/fake-form-page.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

class FormHarness {
  public static readonly PAGE: string = "https://example.com/a";

  public readonly clock: FakeClock = new FakeClock();
  public readonly logs: string[] = [];
  public changes: number = 0;
  public readonly guest: FakeWebViewContents = new FakeWebViewContents(5);
  public readonly page: FakeFormPage = new FakeFormPage(this.guest);
  public readonly guard: WebViewFormGuard;

  public constructor(saved: WebViewSavedSession | null = null, isOn: boolean = true) {
    this.guard = new WebViewFormGuard("1", isOn, saved, (t, signal) => this.clock.waitAsync(t, signal), t => this.logs.push(t),
      () => { this.changes += 1; });
    this.guard.start(this.guest);
  }

  public load(url: string, method: string = "GET", resourceType: string = "mainFrame"): void {
    const request: IWebViewRequest = { id: 1, url, resourceType, method };
    this.guard.noteAnswer(request);
    if (resourceType !== "mainFrame")
      return;
    this.guard.noteDocument(url);
    this.guard.receive(this.guest, "Page.frameNavigated", { frame: { id: "main", loaderId: this.page.main.loader, url } }, String.empty);
  }

  public leaveFor(url: string): void {
    this.page.main.loader += "+";
    this.page.main.state = "Clean";
    this.load(url);
  }

  public receive(method: string, params: object, session: string = String.empty): void {
    this.guard.receive(this.guest, method, params, session);
  }

  public tell(script: string): void {
    this.receive("Runtime.bindingCalled", { name: "noldovaNoteSecret", payload: script });
  }

  public async judgeAsync(...entries: readonly string[]): Promise<string> {
    return FormHarness.describe(await this.guard.judgeAsync(this.guest, FormHarness.history(entries)));
  }

  public last(...entries: readonly string[]): string {
    return FormHarness.describe(this.guard.keepJudged(FormHarness.history(entries)));
  }

  public static history(entries: readonly string[]): WebViewHistory {
    return new WebViewHistory(entries.map(t => {
      const [path = String.empty, state] = t.split("=");
      return { url: `https://example.com/${path}`, title: path, ...state === undefined ? {} : { pageState: state } };
    }), entries.length - 1);
  }

  private static describe(history: WebViewHistory | null): string {
    return Object.isNull(history) ? "none" : history.entries.map(t => `${t.title}=${t.pageState ?? String.empty}`).join(" ");
  }
}

@TestClass
export class WebViewFormGuardTests {
  @TestMethod
  public async watchesThePageAndEachOfItsFramesInAWorldOfItsOwnAndNothingInAViewThatKeepsNoSession(): Promise<void> {
    const harness = new FormHarness();
    const idle = new FormHarness(null, false);

    harness.receive("Target.attachedToTarget", { sessionId: "worker", targetInfo: { type: "worker" } });
    harness.receive("Target.attachedToTarget", { sessionId: "plain" });
    harness.receive("Target.attachedToTarget", { sessionId: "frame", targetInfo: { type: "iframe" } });
    await yieldTurn();

    const { sent, framed } = harness.guest.debugger;
    Assert.areEqual("noldova.forms noldova.forms", sent.filter(t => t.method === "Page.addScriptToEvaluateOnNewDocument").map(t => String(Reflect.get(t.params, "worldName"))).join(" "));
    Assert.areEqual("frame Page.addScriptToEvaluateOnNewDocument,frame Runtime.addBinding", framed.join(","));
    Assert.areEqual(0, idle.guest.debugger.sent.length);
    Assert.areEqual("a=1", await idle.judgeAsync("a=1"));
    Assert.areEqual("a=1", idle.last("a=1"));
  }

  @TestMethod
  public async keepsAPageStateOnlyFromASaveWhileItsEntryWasShownAndEveryFrameWasClean(): Promise<void> {
    const harness = new FormHarness();
    harness.load(FormHarness.PAGE);
    harness.load("https://example.com/frame", "GET", "subFrame");
    harness.page.add(new FakeFormFrame("child", "load-2"));
    harness.receive("Page.frameNavigated", { frame: { id: "child", parentId: "main", loaderId: "load-2", url: "https://example.com/frame#top" } });

    const shown = await harness.judgeAsync("a=1");
    harness.leaveFor("https://example.com/b");
    const left = await harness.judgeAsync("a=2", "b=3");
    const same = await harness.judgeAsync("a=1", "b=3", "b=4");
    const last = harness.last("x=9", "a=1", "b=8");

    Assert.areEqual("a=1", shown);
    Assert.areEqual("a=1 b=3", left);
    Assert.areEqual("a=1 b=3 b=4", same);
    Assert.areEqual("x= a=1 b=4", last);
    Assert.areEqual(0, harness.clock.pending);
  }

  @TestMethod
  public async bringsASavedSessionsStatesBackUntilTheProfileIsCleared(): Promise<void> {
    const harness = new FormHarness(new WebViewSavedSession(FormHarness.history(["a=1", "b=2"]), null));

    const restored = harness.last("a=7", "b=2");
    harness.guard.forget();

    Assert.areEqual("a=1 b=2", restored);
    Assert.areEqual("a= b=", harness.last("a=1", "b=2"));
  }

  @TestMethod
  public async dropsEveryStateOfAPageThatHeldASecretUnderAllItsAddresses(): Promise<void> {
    const harness = new FormHarness();
    harness.load(FormHarness.PAGE);
    const before = await harness.judgeAsync("a=1");
    harness.guard.noteAddress("https://example.com/moved");

    harness.page.main.state = "Secret";
    const secret = await harness.judgeAsync("a=1", "moved=2");
    harness.guard.noteAddress("https://example.com/later");
    harness.page.main.state = "Clean";
    const later = await harness.judgeAsync("a=1", "moved=2", "later=3");
    harness.leaveFor("https://example.com/b");

    Assert.areEqual("a=1", before);
    Assert.areEqual("a= moved=", secret);
    Assert.areEqual("a= moved= later=", later);
    Assert.areEqual("a= moved= later= b=4", await harness.judgeAsync("a=1", "moved=2", "later=3", "b=4"));
  }

  @TestMethod
  public async dropsTheStatesOfThePageAScriptBelongsToAndOfTheLastTwoWhenItCantTell(): Promise<void> {
    const known = new FormHarness();
    const unknown = new FormHarness();
    for (const harness of [known, unknown]) {
      harness.load(FormHarness.PAGE);
      await harness.judgeAsync("a=1");
    }
    const script = known.page.main.script;
    for (const harness of [known, unknown]) {
      harness.leaveFor("https://example.com/b");
      await harness.judgeAsync("a=1", "b=2");
      harness.receive("Runtime.bindingCalled", { name: "another", payload: script });
      harness.tell(harness === known ? script : "a frame's");
    }

    Assert.areEqual("a= b=2", known.last("a=1", "b=2"));
    Assert.areEqual("a= b=", unknown.last("a=1", "b=2"));
  }

  @TestMethod
  @TestData("https://example.com/a", "GET", "https://example.com/a#part", "a=1")
  @TestData("https://example.com/a", "POST", "https://example.com/a", "a=")
  @TestData("https://example.com/other", "GET", "https://example.com/a", "a=")
  @TestData("https://example.com/other", "GET", "about:blank", "a=1")
  public async keepsNoStateOfAPageThatAPostLoadedOrWhoseRequestItDidntSee(answered: string, method: string, shown: string, kept: string): Promise<void> {
    const harness = new FormHarness();
    harness.guard.noteAnswer({ id: 1, url: answered, resourceType: "mainFrame", method });
    harness.guard.noteDocument(shown);

    Assert.areEqual(kept, await harness.judgeAsync("a=1"));
  }

  @TestMethod
  @TestData("subFrame", "GET", "https://frame.test/", "a=1")
  @TestData("subFrame", "POST", "https://frame.test/", "a=")
  @TestData("xhr", "POST", "https://frame.test/", "a=")
  @TestData("xhr", "POST", "about:blank", "a=1")
  public async keepsNoStateOfAPageWithAFrameThatAPostLoadedOrWhoseRequestItDidntSee(type: string, method: string, shown: string, kept: string): Promise<void> {
    const harness = new FormHarness();
    harness.load(FormHarness.PAGE);
    harness.load("https://frame.test/", method, type);
    harness.receive("Page.frameNavigated", { frame: { id: "child", loaderId: "load-2", url: shown } }, "frame");

    Assert.areEqual(kept, await harness.judgeAsync("a=1"));
  }

  @TestMethod
  @TestData(false, false, "remove", "a=")
  @TestData(true, false, "remove", "a=2")
  @TestData(false, true, "remove", "a=2")
  @TestData(false, false, "swap", "a=2")
  public async keepsNoStateOnceAFrameOfThePagesOwnWentWithoutAnAnswer(isScripted: boolean, isAnswered: boolean, reason: string, kept: string): Promise<void> {
    const harness = new FormHarness();
    harness.load(FormHarness.PAGE);
    harness.receive("Page.frameAttached", { frameId: "child", parentFrameId: "main", ...isScripted ? { stack: { callFrames: [] } } : {} });
    if (isAnswered) {
      harness.page.add(new FakeFormFrame("child", "load-2"));
      await harness.judgeAsync("a=1");
      harness.page.frames.pop();
      harness.guest.frames = [1];
    }
    harness.receive("Page.frameDetached", { frameId: "child", reason });

    Assert.areEqual(kept, await harness.judgeAsync("a=2"));
  }

  @TestMethod
  public async leavesANewPageAloneWhenAFrameOfTheOneBeforeGoes(): Promise<void> {
    const harness = new FormHarness();
    harness.load(FormHarness.PAGE);
    harness.receive("Page.frameAttached", { frameId: "child", parentFrameId: "main" });
    harness.leaveFor("https://example.com/b");
    harness.receive("Page.frameDetached", { frameId: "child", reason: "remove" });

    Assert.areEqual("a= b=2", await harness.judgeAsync("a=1", "b=2"));
  }

  @TestMethod
  @TestData("Unknown")
  @TestData(null)
  public async keepsNoStateWhileAFrameCantTell(state: string | null): Promise<void> {
    const harness = new FormHarness();
    harness.load(FormHarness.PAGE);
    const frame = new FakeFormFrame("child", "load-2", "frame");
    frame.state = state;
    harness.receive("Target.attachedToTarget", { sessionId: "frame", targetInfo: { type: "iframe" } });
    harness.page.add(frame);

    const untold = await harness.judgeAsync("a=1");
    frame.state = "Clean";
    const told = await harness.judgeAsync("a=1");
    harness.receive("Target.detachedFromTarget", { sessionId: "frame" });

    Assert.areEqual("a=", untold);
    Assert.areEqual("a=1", told);
    Assert.areEqual("a=1", await harness.judgeAsync("a=2"));
  }

  @TestMethod
  public async asksNoFrameInsideAFrameThatIsGone(): Promise<void> {
    const harness = new FormHarness();
    harness.load(FormHarness.PAGE);
    const inner = new FakeFormFrame("inner", "load-3", "inner");
    inner.state = "Unknown";
    harness.page.add(inner);
    harness.receive("Target.attachedToTarget", { sessionId: "outer", targetInfo: { type: "iframe" } });
    harness.receive("Target.attachedToTarget", { sessionId: "other", targetInfo: { type: "iframe" } });
    harness.receive("Target.attachedToTarget", { sessionId: "inner", targetInfo: { type: "iframe" } }, "outer");
    harness.receive("Target.detachedFromTarget", { sessionId: "other" });
    const before = harness.guest.debugger.framed.length;

    harness.receive("Target.detachedFromTarget", { sessionId: "outer" });
    await harness.judgeAsync("a=1");

    Assert.areEqual(String.empty, harness.guest.debugger.framed.slice(before).filter(t => t.startsWith("inner Page.getFrameTree")).join());
  }

  @TestMethod
  public async keepsNoNewStateOfAPageThatDoesntAnswerWithinASecond(): Promise<void> {
    const harness = new FormHarness();
    harness.load(FormHarness.PAGE);
    harness.page.main.answer = new Promise(() => undefined);

    const judging = harness.judgeAsync("a=1");
    await yieldTurn();
    harness.clock.advance(1000);

    Assert.areEqual("a=", await judging);
  }

  @TestMethod
  public async leavesASaveToTheNextOneWhenThePageOrAFrameChangedMeanwhile(): Promise<void> {
    const harness = new FormHarness();
    harness.load(FormHarness.PAGE);

    harness.page.onRead = () => {
      harness.page.main.loader = "load-9";
    };
    const changed = await harness.judgeAsync("a=1");
    harness.page.onRead = () => undefined;
    const isLeft = await harness.judgeAsync("a=1");
    harness.load("https://example.com/b");
    harness.page.onRead = () => harness.guard.noteDocument("https://example.com/c");
    const left = await harness.judgeAsync("b=1");

    Assert.areEqual("none none none", [changed, isLeft, left].join(" "));
  }

  @TestMethod
  public async asksForASaveOnceWhenAPageHoldsASecret(): Promise<void> {
    const harness = new FormHarness();
    harness.load(FormHarness.PAGE);
    await harness.judgeAsync("a=1");
    const before = harness.changes;

    harness.tell(harness.page.main.script);
    harness.tell(harness.page.main.script);
    harness.guard.noteAddress("https://example.com/a#next");
    harness.page.main.state = "Secret";
    await harness.judgeAsync("a=1");

    Assert.areEqual("0 1", `${before} ${harness.changes}`);
  }

  @TestMethod
  public async keepsNoStateOfAPageWithAnEventItCantRead(): Promise<void> {
    const harness = new FormHarness();
    harness.load(FormHarness.PAGE);

    harness.receive("Page.frameNavigated", { type: "Navigation" });

    Assert.areEqual("a=", await harness.judgeAsync("a=1"));
  }

  @TestMethod
  public async asksThePageAgainAfterTheDebuggerCameBackAndStartsAnewWithAnotherPage(): Promise<void> {
    const harness = new FormHarness();
    harness.load(FormHarness.PAGE);
    harness.receive("Target.attachedToTarget", { sessionId: "frame", targetInfo: { type: "iframe" } });

    harness.guard.reset();
    harness.guard.start(harness.guest);
    const again = await harness.judgeAsync("a=1");
    const other = new FakeWebViewContents(6);
    harness.guard.receive(other, "Page.frameDetached", {}, String.empty);
    harness.guard.start(other);

    Assert.areEqual("a=1", again);
    Assert.areEqual("a=1 b=", harness.last("a=1", "b=2"));
  }

  @TestMethod
  @TestData("nothing", "null")
  @TestData("page", "TypedText")
  @TestData("frame", "TypedText")
  @TestData("silent", "Unclear")
  @TestData("late", "Unclear")
  @TestData("unwatched", "Unclear")
  public async findsTextThatWasTypedInThePageOrAFrameAndCantTellWithoutEachFramesAnswer(way: string, expected: string): Promise<void> {
    const harness = new FormHarness();
    const child = new FakeFormFrame("child", "load-2");
    harness.page.add(child);
    harness.page.main.isUnsent = way === "page";
    child.isUnsent = way === "frame";
    if (way === "silent")
      child.state = null;
    if (way === "late")
      child.answer = Promise.withResolvers<void>().promise;
    if (way === "unwatched")
      harness.guest.frames = [1, 2, 3];

    const asked = harness.guard.findUnsentAsync(harness.guest);
    if (way === "late") {
      await yieldTurn();
      harness.clock.advance(1000);
    }

    Assert.areEqual(expected, String(await asked));
    Assert.areEqual(0, harness.clock.pending);
  }

  @TestMethod
  public async logsWhatItCouldntWatchUnlessThePageOrFrameHadGone(): Promise<void> {
    const harness = new FormHarness();
    await yieldTurn();
    for (const reason of ["target closed", "No frame for given id found", "refused"]) {
      harness.guest.debugger.replies.set("Runtime.addBinding", () => Promise.reject(new Error(reason)));
      harness.guard.start(harness.guest);
      harness.load(FormHarness.PAGE);
      await Condition.waitAsync(() => harness.guest.debugger.methods().at(-1) === "Runtime.addBinding");
      await yieldTurn();
    }

    const line = "Web view 1 has a page whose form fields could not be watched, so its text is not kept: Error: refused";
    Assert.areEqual([line, line].join("|"), harness.logs.join("|"));
  }

  @TestMethod
  public async saysThatAMoveLosesTypedTextOnlyWhereItsPageSaysSoAndThatItIsUnclearWhereNoFrameAnswers(): Promise<void> {
    const harness = new FormHarness();
    const child = new FakeFormFrame("child", "load-2");
    harness.load(FormHarness.PAGE);
    harness.page.add(child);
    const askAsync = async (): Promise<string> => String(await harness.guard.findLostAsync(harness.guest));

    harness.page.main.isUnsent = true;
    const answers = [await askAsync()];
    child.isLost = true;
    answers.push(await askAsync());
    child.state = null;
    answers.push(await askAsync());
    child.state = "Clean";
    child.answer = new Promise(() => undefined);
    const late = askAsync();
    await Condition.waitAsync(() => harness.clock.waits.length === 4);
    harness.clock.advance(harness.clock.waits.at(-1) ?? 0);
    answers.push(await late);

    Assert.areEqual("null,TypedText,Unclear,Unclear", answers.join(","));
  }

  @TestMethod
  public async settlesOnceEachFrameHasAndNotWhenOneTakesTooLong(): Promise<void> {
    const harness = new FormHarness();
    const child = new FakeFormFrame("child", "load-2");
    harness.load(FormHarness.PAGE);
    harness.page.add(child);

    const answers = [await harness.guard.settleAsync(harness.guest)];
    child.settled = new Promise(() => undefined);
    const waits = harness.clock.waits.length;
    const late = harness.guard.settleAsync(harness.guest);
    await Condition.waitAsync(() => harness.clock.waits.length > waits);
    harness.clock.advance(harness.clock.waits.at(-1) ?? 0);
    answers.push(await late);

    Assert.areEqual("true,false,7000", [...answers, harness.clock.waits.at(-1)].join(","));
  }

  @TestMethod
  @TestData("nothing")
  @TestData("a password in another frame")
  @TestData("a frame that never came up")
  @TestData("an event nobody could read")
  @TestData("an address that held a password before")
  @TestData("a page nobody saw arrive")
  public async saysThatAMoveLosesTypedTextExactlyWhenTheSessionKeepsNoStateOfThePage(way: string): Promise<void> {
    const harness = new FormHarness();
    const child = new FakeFormFrame("child", "load-2");
    if (way !== "a page nobody saw arrive")
      harness.load(FormHarness.PAGE);
    if (way === "an address that held a password before") {
      harness.page.main.state = "Secret";
      await harness.judgeAsync("a=0");
      harness.leaveFor("https://example.com/b");
      harness.leaveFor(FormHarness.PAGE);
    }
    harness.page.add(child);
    if (way === "a password in another frame")
      child.state = "Secret";
    else if (way === "a frame that never came up")
      harness.guest.frames = [1, 2, 3];
    else if (way === "an event nobody could read")
      harness.receive("Page.frameNavigated", { type: "Navigation" });

    const untyped = await harness.guard.findLostAsync(harness.guest);
    harness.page.main.isUnsent = true;
    const typed = await harness.guard.findLostAsync(harness.guest);
    const kept = await harness.judgeAsync("a=1");

    Assert.areEqual(way === "nothing" ? "null null a=1" : `${way === "a frame that never came up" ? "Unclear" : "null"} TypedText a=`, `${String(untyped)} ${String(typed)} ${kept}`);
  }
}
