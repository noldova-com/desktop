/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewHistoryPress } from "../../src/services/web-view-history-press.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewHistoryPressTests {
  private readonly clock: FakeClock = new FakeClock();
  private readonly guest: FakeWebViewContents = new FakeWebViewContents(5);
  private readonly press: WebViewHistoryPress = new WebViewHistoryPress((t, signal) => this.clock.waitAsync(t, signal), () => this.clock.now());

  @TestMethod
  public async listensInItsOwnWorldFromAPagesStart(): Promise<void> {
    await WebViewHistoryPress.hearAsync(this.guest, "a");
    const [binding, script] = this.guest.debugger.sent;

    Assert.areEqual("a Runtime.addBinding,a Page.addScriptToEvaluateOnNewDocument", this.guest.debugger.framed.join(","));
    Assert.areEqual("{\"name\":\"noldovaNoteHistory\",\"executionContextName\":\"noldova.history\"}", JSON.stringify(binding?.params));
    Assert.areEqual("noldova.history true", ["worldName", "runImmediately"].map(t => Reflect.get(script?.params ?? {}, t)).join(" "));
    Assert.isTrue(String(Reflect.get(script?.params ?? {}, "source")).includes("globalThis.noldovaNoteHistory"));
  }

  @TestMethod
  public async listensAgainInADocumentThatAFrameShowsWithoutLosingAPressBetween(): Promise<void> {
    await WebViewHistoryPress.hearFrameAsync(this.guest, "frame-1", "a");

    Assert.areEqual("a Page.createIsolatedWorld,a Runtime.addBinding", this.guest.debugger.framed.join(","));
    Assert.areEqual(JSON.stringify([{ frameId: "frame-1", worldName: "noldova.history" }, { name: "noldovaNoteHistory", executionContextName: "noldova.history" }]),
      JSON.stringify(this.guest.debugger.sent.map(t => t.params)));
  }

  @TestMethod
  @TestData(true, false)
  @TestData(false, true)
  public async leavesAPressToThePageOnlyWhenItHandledIt(isTaken: boolean, expected: boolean): Promise<void> {
    const asked = this.press.isForPaneAsync("back");

    this.tell(isTaken, 0);

    Assert.areEqual(expected, await asked);
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  @TestData("back", true)
  @TestData("back", false)
  @TestData("Alt+ArrowLeft", true)
  @TestData("Alt+ArrowLeft", false)
  public async takesNoAnswerFromAPressNobodyAskedAboutHoweverLateItsAnswerComes(press: string, isTaken: boolean): Promise<void> {
    this.press.note(press);
    this.clock.advance(80);
    const asked = this.press.isForPaneAsync(press);
    this.clock.advance(10);

    this.tell(!isTaken, 0, press);
    this.clock.advance(400);
    this.tell(isTaken, 80, press);

    Assert.areEqual(!isTaken, await asked);
  }

  @TestMethod
  public async takesNoAnswerFromAnotherKeyOrAPressItNeverSaw(): Promise<void> {
    const asked = this.press.isForPaneAsync("back");

    this.tell(true, 0, "forward");
    this.tell(true, 0, "Alt+ArrowLeft");
    this.tell(true, 500);
    this.tell(false, 0);
    this.tell(true, 0);

    Assert.isTrue(await asked);
  }

  @TestMethod
  public async givesEachAnswerToItsOwnPressInWhateverOrderTheFramesTellThem(): Promise<void> {
    const first = this.press.isForPaneAsync("back");
    this.clock.advance(80);
    const second = this.press.isForPaneAsync("back");
    this.clock.advance(300);

    this.tell(true, 80);
    this.tell(false, 0);

    Assert.areEqual("true,false", [await first, await second].join(","));
  }

  @TestMethod
  public async givesEachAnswerToItsOwnPressWhenTheHostHeardThePressesLate(): Promise<void> {
    this.clock.advance(300);
    const first = this.press.isForPaneAsync("back");
    this.clock.advance(1);
    const second = this.press.isForPaneAsync("back");

    this.tell(true, 0);
    this.tell(false, 80);

    Assert.areEqual("false,true", [await first, await second].join(","));
  }

  @TestMethod
  public async takesAnAnswerWhoseClockIsALittleAhead(): Promise<void> {
    const asked = this.press.isForPaneAsync("back");

    this.tell(true, 15);

    Assert.isFalse(await asked);
  }

  @TestMethod
  public async takesNoAnswerThatComesAfterItsPressWasGivenUp(): Promise<void> {
    const first = this.press.isForPaneAsync("back");
    this.clock.advance(1000);
    const given = await first;
    const second = this.press.isForPaneAsync("back");
    this.clock.advance(10);

    this.tell(true, 0);
    this.tell(false, 1000);

    Assert.areEqual("true,true", [given, await second].join(","));
  }

  @TestMethod
  public async waitsAWholeSecondForThePagesAnswerAndThenGoesOn(): Promise<void> {
    const handled = this.press.isForPaneAsync("back");
    const answers: boolean[] = [];
    const silent = this.press.isForPaneAsync("forward").then(t => answers.push(t));
    this.clock.advance(999);
    await WebViewHistoryPressTests.drainAsync();
    this.tell(true, 0);
    const early = answers.length;
    this.clock.advance(1);
    await silent;

    Assert.areEqual("false 0 true", `${await handled} ${early} ${answers.join(",")}`);
    Assert.areEqual(0, this.guest.debugger.sent.length);
  }

  @TestMethod
  public async isForNoPaneOnceThePageItWasMeantForIsLeftAndTakesNoAnswerOfThatPageLater(): Promise<void> {
    const left = this.press.isForPaneAsync("back");
    this.clock.advance(50);
    this.press.leavePage();
    this.clock.advance(50);
    const next = this.press.isForPaneAsync("back");

    this.tell(true, 0);
    this.tell(false, 100);

    Assert.areEqual("false,true", [await left, await next].join(","));
  }

  @TestMethod
  public async keepsAPressThatWaitsHoweverManyComeAfterItUntilItsPageIsLeft(): Promise<void> {
    const left = this.press.isForPaneAsync("back");
    for (let count = 0; count < 40; count += 1) {
      this.clock.advance(5);
      this.press.note("back");
    }
    this.press.leavePage();
    this.clock.advance(100);
    const next = this.press.isForPaneAsync("back");
    this.clock.advance(10);

    this.tell(true, 0);
    this.tell(false, 300);

    Assert.areEqual("false,true", [await left, await next].join(","));
  }

  @TestMethod
  public async takesNoAnswerAMinuteLateForANewerPressAndNeverForgetsOneThatStillWaits(): Promise<void> {
    const clock = new FakeClock();
    const press = new WebViewHistoryPress(() => new Promise(() => undefined), () => clock.now());
    press.note("forward");
    const waiting = press.isForPaneAsync("back");
    clock.advance(60_000);
    const next = press.isForPaneAsync("forward");

    for (const [name, isTaken, madeAt] of [["forward", false, 0], ["forward", true, 60_000], ["back", false, 0]] as const)
      press.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", payload: JSON.stringify({ press: name, isTaken, madeAt }) });

    Assert.areEqual("true,false", [await waiting, await next].join(","));
  }

  @TestMethod
  @TestData("Runtime.bindingCalled", "noldovaNoteHistory", true)
  @TestData("Runtime.bindingCalled", "noldovaNoteLink", false)
  @TestData("Page.frameNavigated", "noldovaNoteHistory", false)
  public takesOnlyItsOwnReports(method: string, name: string, expected: boolean): void {
    Assert.areEqual(expected, this.press.receive(method, { name, payload: JSON.stringify({ press: "back", isTaken: true, madeAt: 0 }) }));
  }

  private tell(isTaken: boolean, madeAt: number, press: string = "back"): void {
    this.press.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", payload: JSON.stringify({ press, isTaken, madeAt }) });
  }

  private static async drainAsync(): Promise<void> {
    for (let turn = 0; turn < 10; turn += 1)
      await new Promise(resolve => setImmediate(resolve));
  }
}
