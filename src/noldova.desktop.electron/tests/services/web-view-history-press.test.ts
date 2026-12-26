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
  private readonly press: WebViewHistoryPress = new WebViewHistoryPress((t, signal) => this.clock.waitAsync(t, signal));
  private readonly evaluated: string[] = [];

  @TestMethod
  public async listensInItsOwnWorldFromAPagesStart(): Promise<void> {
    await WebViewHistoryPress.hearAsync(this.guest, "a");
    const [sent] = this.guest.debugger.sent;
    const read = (name: string): unknown => Reflect.get(sent?.params ?? {}, name);

    Assert.areEqual("a Page.addScriptToEvaluateOnNewDocument", this.guest.debugger.framed.join(","));
    Assert.areEqual("noldova.history true", `${read("worldName")} ${read("runImmediately")}`);
    Assert.isTrue(String(read("source")).includes("globalThis.noldovaTakeHistoryPress"));
  }

  @TestMethod
  @TestData(true, null, false)
  @TestData(null, false, true)
  @TestData(null, null, true)
  @TestData("yes", 1, true)
  public async takesTheAnswerOfTheFrameThatGotThePress(page: unknown, frame: unknown, expected: boolean): Promise<void> {
    this.answer(session => Promise.resolve({ result: { value: session === "a" ? frame : page } }));

    const isForPane = await this.askAsync();

    Assert.areEqual(expected, isForPane);
    Assert.areEqual("globalThis.noldovaTakeHistoryPress?.(\"back\") ?? null", Reflect.get(this.guest.debugger.sent.find(t => t.method === "Runtime.evaluate")?.params ?? {}, "expression"));
  }

  @TestMethod
  public async waitsForNoOtherFrameOnceTheOneThatGotThePressAnswers(): Promise<void> {
    this.answer(session => session === "a" ? Promise.resolve({ result: { value: true } }) : new Promise(() => undefined));

    Assert.isFalse(await this.askAsync());
  }

  @TestMethod
  public async asksForAPressOnlyOnceTheFramesThatDidNotGetTheOneBeforeStoppedWaitingForIt(): Promise<void> {
    const released = Promise.withResolvers<unknown>();
    this.answer((session, expression) => expression.includes("Release") ? released.promise : Promise.resolve({ result: { value: session === "a" ? null : false } }));

    const first = await this.askAsync();
    const second = this.askAsync();
    await WebViewHistoryPressTests.drainAsync();
    const before = this.evaluated.join(",");
    released.resolve({});

    Assert.areEqual("true,true", [first, await second].join(","));
    Assert.areEqual("Take,a Take,a Release", before);
    Assert.areEqual("Take,a Take,a Release,Take,a Take", this.evaluated.slice(0, 5).join(","));
  }

  @TestMethod
  public async goesOnToTheNextPressWhenAFrameNeverStopsWaiting(): Promise<void> {
    this.answer((session, expression) => expression.includes("Release") ? new Promise(() => undefined) : Promise.resolve({ result: { value: session === "a" ? null : false } }));

    await this.askAsync();
    const second = this.askAsync();
    await WebViewHistoryPressTests.drainAsync();
    this.clock.advance(1000);

    Assert.isTrue(await second);
  }

  @TestMethod
  public async isForNoPaneOnceThePageItWasMeantForIsLeft(): Promise<void> {
    this.answer(() => new Promise(() => undefined));

    const asked = this.askAsync();
    const waiting = this.askAsync();
    await WebViewHistoryPressTests.drainAsync();
    this.press.leavePage();
    const answers = [await asked, await waiting];
    this.answer(() => Promise.resolve({ result: { value: false } }));

    Assert.areEqual("false,false,true", [...answers, await this.askAsync()].join(","));
    Assert.areEqual("Take,a Take,Take,a Take", this.evaluated.slice(0, 4).join(","));
  }

  private answer(evaluate: (session: string, expression: string) => Promise<unknown>): void {
    const { replies } = this.guest.debugger;
    replies.set("Page.getFrameTree", (_params, session = "main") => Promise.resolve({ frameTree: { frame: { id: session } } }));
    replies.set("Page.createIsolatedWorld", () => Promise.resolve({ executionContextId: 1 }));
    replies.set("Runtime.evaluate", (params, session = String.empty) => {
      const expression = String(Reflect.get(params, "expression"));
      this.evaluated.push(`${session} ${expression.includes("Release") ? "Release" : "Take"}`.trim());
      return evaluate(session, expression);
    });
  }

  private askAsync(): Promise<boolean> {
    return this.press.isForPaneAsync(this.guest, [undefined, "a"], "back");
  }

  private static async drainAsync(): Promise<void> {
    for (let turn = 0; turn < 10; turn += 1)
      await new Promise(resolve => setImmediate(resolve));
  }
}
