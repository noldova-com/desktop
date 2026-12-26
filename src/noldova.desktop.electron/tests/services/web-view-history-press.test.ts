/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { runInNewContext } from "node:vm";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { Resources } from "../../src/resources.js";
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
    await WebViewHistoryPress.hearAsync(this.guest, "globalThis.noldovaNoteHistory", "a");
    const [binding, script] = this.guest.debugger.sent;

    Assert.areEqual("a Runtime.addBinding,a Page.addScriptToEvaluateOnNewDocument", this.guest.debugger.framed.join(","));
    Assert.areEqual("{\"name\":\"noldovaNoteHistory\",\"executionContextName\":\"noldova.history\"}", JSON.stringify(binding?.params));
    Assert.areEqual("noldova.history true", ["worldName", "runImmediately"].map(t => Reflect.get(script?.params ?? {}, t)).join(" "));
    Assert.isTrue(String(Reflect.get(script?.params ?? {}, "source")).includes("globalThis.noldovaNoteHistory"));
  }

  @TestMethod
  public async listensAgainInADocumentThatAFrameShowsWithoutLosingAPressBetween(): Promise<void> {
    this.guest.debugger.replies.set("Page.createIsolatedWorld", () => Promise.resolve({ executionContextId: 7 }));
    const world = await WebViewHistoryPress.hearFrameAsync(this.guest, "frame-1", "a");

    Assert.areEqual("{\"executionContextId\":7}", JSON.stringify(world));
    Assert.areEqual("a Page.createIsolatedWorld,a Runtime.addBinding", this.guest.debugger.framed.join(","));
    Assert.areEqual(JSON.stringify([{ frameId: "frame-1", worldName: "noldova.history" }, { name: "noldovaNoteHistory", executionContextName: "noldova.history" }]),
      JSON.stringify(this.guest.debugger.sent.map(t => t.params)));
  }

  @TestMethod
  @TestData(true, false)
  @TestData(false, true)
  public async leavesAPressToThePageOnlyWhenItHandledIt(isTaken: boolean, expected: boolean): Promise<void> {
    const asked = this.press.isForPaneAsync("back");

    this.tell(isTaken);

    Assert.areEqual(expected, await asked);
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  @TestData("back", true, false)
  @TestData("back", false, true)
  @TestData("back", false, false)
  @TestData("back", true, null)
  @TestData("back", false, null)
  @TestData("back", null, null)
  @TestData("Alt+ArrowLeft", true, false)
  @TestData("Alt+ArrowLeft", false, true)
  @TestData("Alt+ArrowLeft", false, false)
  @TestData("Alt+ArrowLeft", true, null)
  @TestData("Alt+ArrowLeft", false, null)
  @TestData("Alt+ArrowLeft", null, null)
  public async movesNothingWhileAnotherPressOfTheSameKindIsOpenWhicheverCameFirstAndWhateverIsAnswered(press: string, first: boolean | null, second: boolean | null): Promise<void> {
    const answers: boolean[] = [];
    for (const isOtherFirst of [true, false]) {
      const clock = new FakeClock();
      const presses = new WebViewHistoryPress((t, signal) => clock.waitAsync(t, signal), () => clock.now());
      if (isOtherFirst)
        presses.noteOther(press);
      const asked = presses.isForPaneAsync(press);
      if (!isOtherFirst)
        presses.noteOther(press);
      for (const isTaken of [first, second].filter(t => !Object.isNull(t)))
        presses.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", payload: JSON.stringify({ press, isTaken }) });
      clock.advance(1000);
      answers.push(await asked);
    }

    Assert.areEqual("false,false", answers.join(","));
  }

  @TestMethod
  @TestData(1999, true, false)
  @TestData(1999, false, false)
  @TestData(2000, true, true)
  @TestData(2000, false, true)
  public async judgesAPressAloneTwoSecondsAfterTheOtherWhetherThatWasAnsweredOrNot(milliseconds: number, isAnswered: boolean, expected: boolean): Promise<void> {
    this.press.noteOther("back");
    if (isAnswered)
      this.tell(true);
    this.clock.advance(milliseconds);
    const asked = this.press.isForPaneAsync("back");

    this.tell(false);

    Assert.areEqual(expected, await asked);
  }

  @TestMethod
  @TestData("back", true, false)
  @TestData("back", false, true)
  @TestData("Alt+ArrowLeft", true, false)
  @TestData("Alt+ArrowLeft", false, true)
  public async movesNothingAfterASecondOtherPressWhenTheFirstOnesAnswerComesLate(press: string, first: boolean, second: boolean): Promise<void> {
    this.press.noteOther(press);
    this.clock.advance(2100);
    this.press.noteOther(press);
    this.tell(true, press);
    const asked = this.press.isForPaneAsync(press);

    this.tell(first, press);
    this.tell(second, press);
    this.clock.advance(1000);

    Assert.isFalse(await asked);
  }

  @TestMethod
  @TestData("back", 1990, false, true)
  @TestData("back", 1990, true, false)
  @TestData("back", 2050, false, true)
  @TestData("back", 2050, true, false)
  @TestData("Alt+ArrowLeft", 1990, false, true)
  @TestData("Alt+ArrowLeft", 1990, true, false)
  @TestData("Alt+ArrowLeft", 2050, false, true)
  @TestData("Alt+ArrowLeft", 2050, true, false)
  public async movesNothingOnEitherSideOfTheOthersEndWhenItsAnswerCameBetweenAndThePageHandledOnePress(press: string, again: number, first: boolean, second: boolean): Promise<void> {
    this.press.noteOther(press);
    this.clock.advance(1900);
    const asked = [this.press.isForPaneAsync(press)];
    this.clock.advance(50);
    this.tell(true, press);
    this.clock.advance(again - 1950);
    asked.push(this.press.isForPaneAsync(press));

    this.tell(first, press);
    this.tell(second, press);
    this.clock.advance(1000);

    Assert.areEqual("false,false", (await Promise.all(asked)).join(","));
  }

  @TestMethod
  @TestData(999, true, "{\"press\":\"back\",\"isTaken\":true}")
  @TestData(999, false, "{\"press\":\"back\",\"isTaken\":false}")
  @TestData(1000, true, "")
  @TestData(1000, false, "")
  public tellsNoAnswerASecondAfterThePress(age: number, isTaken: boolean, expected: string): void {
    const told: string[] = [];
    const listeners = new Map<string, (event: object) => void>();
    runInNewContext(Resources.historyScript, {
      addEventListener: (type: string, listener: (event: object) => void) => listeners.set(type, listener),
      setTimeout: (action: () => void) => action(),
      performance: { now: () => 5000 },
      noldovaNoteHistory: (report: string) => told.push(report)
    });

    listeners.get("mouseup")?.({ isTrusted: true, button: 3, timeStamp: 5000 - age, defaultPrevented: isTaken });

    Assert.areEqual(expected, told.join(","));
  }

  @TestMethod
  public async takesNoAnswerFromAnotherKeyAndNoneForAPressItNeverSaw(): Promise<void> {
    this.tell(true);
    this.tell(false);
    this.press.noteOther("forward");
    const asked = this.press.isForPaneAsync("back");

    this.tell(true, "forward");
    this.tell(true, "Alt+ArrowLeft");
    this.tell(false);

    Assert.isTrue(await asked);
  }

  @TestMethod
  @TestData(false, false, "true,true")
  @TestData(false, true, "true,false")
  @TestData(true, false, "false,false")
  public async movesOnceForEachUnhandledPressOfThePersonsAndNoMoreOnceOneWasHandled(first: boolean, second: boolean, expected: string): Promise<void> {
    const asked = [this.press.isForPaneAsync("back"), this.press.isForPaneAsync("back")];

    this.tell(first);
    this.tell(second);

    Assert.areEqual(expected, (await Promise.all(asked)).join(","));
  }

  @TestMethod
  public async waitsAWholeSecondForThePagesAnswerAndThenGoesOn(): Promise<void> {
    const handled = this.press.isForPaneAsync("back");
    const answers: boolean[] = [];
    const silent = this.press.isForPaneAsync("forward").then(t => answers.push(t));
    this.clock.advance(999);
    await WebViewHistoryPressTests.drainAsync();
    this.tell(true);
    const early = answers.length;
    this.clock.advance(1);
    await silent;

    Assert.areEqual("false 0 true", `${await handled} ${early} ${answers.join(",")}`);
    Assert.areEqual(0, this.guest.debugger.sent.length);
  }

  @TestMethod
  public async takesNoLateAnswerOfAPressThatWasGivenUpOrLeftForTheNext(): Promise<void> {
    const left = this.press.isForPaneAsync("back");
    this.press.leavePage();
    this.clock.advance(100);
    const answers: boolean[] = [];
    const next = this.press.isForPaneAsync("back").then(t => answers.push(t));

    this.tell(false);
    await WebViewHistoryPressTests.drainAsync();
    const early = answers.length;
    this.tell(true);
    await next;

    Assert.areEqual("false 0 false", `${await left} ${early} ${answers.join(",")}`);
  }

  @TestMethod
  public async keepsAPressThatStillWaitsHoweverLongUntilItsPageIsLeft(): Promise<void> {
    const press = new WebViewHistoryPress(() => new Promise(() => undefined), () => this.clock.now());
    const asked = press.isForPaneAsync("back");
    this.clock.advance(5000);
    press.noteOther("forward");

    press.leavePage();

    Assert.isFalse(await asked);
  }

  @TestMethod
  @TestData("Runtime.bindingCalled", "noldovaNoteHistory", true)
  @TestData("Runtime.bindingCalled", "noldovaNoteLink", false)
  @TestData("Page.frameNavigated", "noldovaNoteHistory", false)
  public takesOnlyItsOwnReports(method: string, name: string, expected: boolean): void {
    Assert.areEqual(expected, this.press.receive(method, { name, payload: JSON.stringify({ press: "back", isTaken: true }) }));
  }

  private tell(isTaken: boolean, press: string = "back"): void {
    this.press.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", payload: JSON.stringify({ press, isTaken }) });
  }

  private static async drainAsync(): Promise<void> {
    for (let turn = 0; turn < 10; turn += 1)
      await new Promise(resolve => setImmediate(resolve));
  }
}
