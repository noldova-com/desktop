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

    Assert.areEqual("a Page.createIsolatedWorld,a Runtime.removeBinding,a Runtime.addBinding", this.guest.debugger.framed.join(","));
    Assert.areEqual(JSON.stringify([{ frameId: "frame-1", worldName: "noldova.history" }, { name: "noldovaNoteHistory" }, { name: "noldovaNoteHistory", executionContextName: "noldova.history" }]),
      JSON.stringify(this.guest.debugger.sent.map(t => t.params)));
  }

  @TestMethod
  @TestData(true, false)
  @TestData(false, true)
  public async leavesAPressToThePageOnlyWhenItHandledIt(isTaken: boolean, expected: boolean): Promise<void> {
    const asked = this.askAsync();

    this.tell(isTaken);

    Assert.areEqual(expected, await asked);
    await WebViewHistoryPressTests.drainAsync();
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async takesNoAnswerFromAPressNobodyAskedAbout(isTaken: boolean): Promise<void> {
    this.press.note("back");
    this.clock.advance(100);
    const asked = this.askAsync();
    this.clock.advance(5);

    this.tell(isTaken, 105);
    this.tell(!isTaken, 5);

    Assert.areEqual(isTaken, await asked);
  }

  @TestMethod
  public async takesNoAnswerFromAnotherKeyOrAPressItNeverSaw(): Promise<void> {
    const asked = this.askAsync();

    this.tell(true, 0, "forward");
    this.tell(true, 0, "Alt+ArrowLeft");
    this.tell(false);
    this.tell(true);

    Assert.isTrue(await asked);
  }

  @TestMethod
  public async givesEachAnswerToItsOwnPressInWhateverOrderTheFramesTellThem(): Promise<void> {
    const first = this.askAsync();
    this.clock.advance(200);
    const second = this.askAsync();

    this.tell(true, 1);
    this.tell(false, 200);

    Assert.areEqual("true,false", [await first, await second].join(","));
  }

  @TestMethod
  public async takesNoAnswerThatComesAfterItsPressWasGivenUp(): Promise<void> {
    this.guest.debugger.replies.set("Page.getFrameTree", () => new Promise(() => undefined));
    const first = this.askAsync();
    this.clock.advance(1000);
    const given = await first;
    const second = this.askAsync();
    this.clock.advance(10);

    this.tell(true, 1010);
    this.tell(false, 10);

    Assert.areEqual("true,true", [given, await second].join(","));
  }

  @TestMethod
  public async goesOnSoonWhenEveryFrameAnswersAndNoneHeardThePressAndAfterASecondWhenOneIsBusy(): Promise<void> {
    const { replies } = this.guest.debugger;
    replies.set("Page.getFrameTree", (_params, session) => session === "a" ? Promise.reject(new Error("Session with given id not found.")) : Promise.resolve({}));
    const quiet = this.askAsync();
    await WebViewHistoryPressTests.drainAsync();
    this.clock.advance(250);
    const whenQuiet = await quiet;
    replies.set("Page.getFrameTree", () => new Promise(() => undefined));
    const answers: boolean[] = [];
    const busy = this.askAsync().then(t => answers.push(t));
    await WebViewHistoryPressTests.drainAsync();
    this.clock.advance(999);
    await WebViewHistoryPressTests.drainAsync();
    const early = answers.length;
    this.clock.advance(1);
    await busy;

    Assert.areEqual("true 0 true", `${whenQuiet} ${early} ${answers.join(",")}`);
  }

  @TestMethod
  public async isForNoPaneOnceThePageItWasMeantForIsLeftAndTakesNoAnswerOfThatPageLater(): Promise<void> {
    const left = this.askAsync();
    this.clock.advance(50);
    this.press.leavePage();
    this.clock.advance(50);
    const next = this.askAsync();

    this.tell(true, 100);
    this.tell(false);

    Assert.areEqual("false,true", [await left, await next].join(","));
  }

  @TestMethod
  public async keepsTheAnswersOfTheNewestPresses(): Promise<void> {
    for (let count = 0; count < 20; count += 1)
      this.press.note("back");
    this.clock.advance(10);
    const asked = this.askAsync();

    this.tell(true);

    Assert.isFalse(await asked);
  }

  @TestMethod
  @TestData("Runtime.bindingCalled", "noldovaNoteHistory", true)
  @TestData("Runtime.bindingCalled", "noldovaNoteLink", false)
  @TestData("Page.frameNavigated", "noldovaNoteHistory", false)
  public takesOnlyItsOwnReports(method: string, name: string, expected: boolean): void {
    Assert.areEqual(expected, this.press.receive(method, { name, payload: JSON.stringify({ press: "back", isTaken: true, age: 0 }) }));
  }

  private tell(isTaken: boolean, age: number = 0, press: string = "back"): void {
    this.press.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", payload: JSON.stringify({ press, isTaken, age }) });
  }

  private askAsync(): Promise<boolean> {
    return this.press.isForPaneAsync(this.guest, [undefined, "a"], "back");
  }

  private static async drainAsync(): Promise<void> {
    for (let turn = 0; turn < 10; turn += 1)
      await new Promise(resolve => setImmediate(resolve));
  }
}
