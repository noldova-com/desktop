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
  @TestData(true, null, true)
  @TestData(null, false, false)
  @TestData(null, null, false)
  @TestData("yes", 1, false)
  public async takesTheAnswerOfTheFrameThatGotThePress(page: unknown, frame: unknown, expected: boolean): Promise<void> {
    this.answer(session => Promise.resolve({ result: { value: session === "a" ? frame : page } }));

    const isTaken = await this.askAsync();

    Assert.areEqual(expected, isTaken);
    Assert.areEqual("globalThis.noldovaTakeHistoryPress?.(\"back\") ?? null", Reflect.get(this.guest.debugger.sent.find(t => t.method === "Runtime.evaluate")?.params ?? {}, "expression"));
  }

  @TestMethod
  public async waitsForNoOtherFrameOnceTheOneThatGotThePressAnswers(): Promise<void> {
    this.answer(session => session === "a" ? Promise.resolve({ result: { value: true } }) : new Promise(() => undefined));

    Assert.isTrue(await this.askAsync());
  }

  private answer(evaluate: (session: string) => Promise<unknown>): void {
    const { replies } = this.guest.debugger;
    replies.set("Page.getFrameTree", () => Promise.resolve({ frameTree: { frame: { id: "main" } } }));
    replies.set("Page.createIsolatedWorld", () => Promise.resolve({ executionContextId: 1 }));
    replies.set("Runtime.evaluate", (_params, session = String.empty) => evaluate(session));
  }

  private askAsync(): Promise<boolean> {
    return WebViewHistoryPress.isTakenByPageAsync(this.guest, [undefined, "a"], "back", (t, signal) => this.clock.waitAsync(t, signal));
  }
}
