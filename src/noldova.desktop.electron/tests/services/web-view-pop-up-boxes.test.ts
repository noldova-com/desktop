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
import { WebViewBoxKind } from "@noldova/desktop.electron";

import { WebViewPopUpBoxes } from "../../src/services/web-view-pop-up-boxes.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { FakePopUpWindow } from "../fixtures/fake-pop-up-window.fixture.js";
import { WebViewBoxRequestFixture } from "../fixtures/web-view-box-request.fixture.js";

@TestClass
export class WebViewPopUpBoxesTests {
  private readonly clock: FakeClock = new FakeClock();
  private readonly window: FakePopUpWindow = new FakePopUpWindow(31);
  private readonly answers: string[] = [];
  private refusals: number = 0;
  private isAllowed: boolean = true;
  private readonly boxes: WebViewPopUpBoxes = new WebViewPopUpBoxes(this.window, () => this.isAllowed, () => {
    this.refusals += 1;
  }, (t, signal) => this.clock.waitAsync(t, signal), () => this.clock.now());

  public constructor() {
    this.window.contents.url = "https://example.com/sign-in";
  }

  @TestMethod
  public async asksInTheSystemsBoxWhichNamesTheSiteAndOffersAnEndFromTheSecondOn(): Promise<void> {
    const responses = [{ response: 0, checkboxChecked: false }, { response: 1, checkboxChecked: false }, { response: 0, checkboxChecked: true }];
    this.window.answerAsync = () => Promise.resolve(responses.shift() ?? { response: 1, checkboxChecked: false });
    await this.askAsync(WebViewBoxKind.Message);
    await this.askAsync(WebViewBoxKind.Confirm);
    await this.askAsync(WebViewBoxKind.Confirm);
    await this.askAsync(WebViewBoxKind.Confirm);

    Assert.areEqual("true,false,true,false", this.answers.join(","));
    Assert.areEqual(1, this.refusals);
    Assert.areEqual(JSON.stringify([
      ["example.com says", "Go on?", ["OK"], 0, null], ["example.com asks", "Go on?", ["OK", "Cancel"], 1, "Don’t show more boxes from this page"],
      ["example.com asks", "Go on?", ["OK", "Cancel"], 1, "Don’t show more boxes from this page"]
    ]), JSON.stringify(this.window.questions.map(t => [t.message, t.detail, t.buttons, t.cancelId, t.checkboxLabel ?? null])));
  }

  @TestMethod
  public async cutsATextThatWouldNotFitOnAScreenAndNamesAPageWithoutASite(): Promise<void> {
    this.window.contents.origin = "null";
    for (const text of ["x".repeat(5000), "line\n".repeat(40)]) {
      this.window.contents.askBox({ ...new WebViewBoxRequestFixture(WebViewBoxKind.Message), text }, () => undefined);
      this.boxes.end();
    }
    await yieldTurn();

    Assert.areEqual("This page says,This page says", this.window.questions.map(t => t.message).join(","));
    Assert.areEqual(`${"x".repeat(1000)}…`, this.window.questions[0]?.detail);
    Assert.areEqual(`${new Array(15).fill("line").join("\n")}…`, this.window.questions[1]?.detail);
  }

  @TestMethod
  public async answersNoForAPromptAndForAPopUpAnAgentMayReach(): Promise<void> {
    await this.askAsync(WebViewBoxKind.Prompt);
    this.isAllowed = false;
    await this.askAsync(WebViewBoxKind.Message);

    Assert.areEqual("false,false", this.answers.join(","));
    Assert.areEqual("0 2", `${this.window.questions.length} ${this.refusals}`);
  }

  @TestMethod
  @TestData("end")
  @TestData("leave")
  @TestData("close")
  @TestData("window")
  @TestData("process")
  @TestData("cancel")
  @TestData("document")
  public async endsTheSystemsBoxWhenItsPageOrItsViewGoes(way: string): Promise<void> {
    await this.askAsync(WebViewBoxKind.Confirm);
    const signal = this.window.questions[0]?.signal;
    const before = signal?.aborted;
    if (way === "end")
      this.boxes.end();
    else if (way === "leave")
      this.boxes.leave();
    else if (way === "close")
      this.boxes.close();
    else if (way === "window")
      this.window.close();
    else if (way === "process")
      this.window.contents.emit("render-process-gone");
    else if (way === "cancel")
      this.window.contents.cancelBoxes();
    else
      this.window.contents.emit("did-navigate");

    Assert.areEqual("false true false", `${before} ${signal?.aborted} ${this.answers.join(",")}`);
  }

  @TestMethod
  public async showsBoxesAgainOnceTheViewStaysAndAfterTheSystemRefusedOne(): Promise<void> {
    this.boxes.leave();
    await this.askAsync(WebViewBoxKind.Confirm);
    this.boxes.stay();
    this.window.answerAsync = () => Promise.reject(new Error("The window is gone."));
    await this.askAsync(WebViewBoxKind.Confirm);
    this.window.answerAsync = () => Promise.resolve({ response: 0, checkboxChecked: false });
    await this.askAsync(WebViewBoxKind.Confirm);

    Assert.areEqual("false,false,true", this.answers.join(","));
    Assert.areEqual(2, this.window.questions.length);
  }

  private async askAsync(kind: WebViewBoxKind): Promise<void> {
    this.window.contents.askBox(new WebViewBoxRequestFixture(kind), isAccepted => this.answers.push(String(isAccepted)));
    await yieldTurn();
  }
}
