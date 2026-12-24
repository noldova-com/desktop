/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import type { IWebViewMouseEvent, IWebViewPointerEvent } from "@noldova/desktop.electron";

import { FakePressTarget } from "../fixtures/fake-press-target.fixture.js";
import { WebViewPressOrder } from "../../src/services/web-view-press-order.js";

@TestClass
export class WebViewPressOrderTests {
  private readonly limits: PromiseWithResolvers<void>[] = [];
  private readonly answers: PromiseWithResolvers<unknown>[] = [];
  private readonly sent: string[] = [];
  private readonly view: FakePressTarget = new FakePressTarget(7, this.sent);
  private readonly order: WebViewPressOrder = new WebViewPressOrder((_milliseconds, signal) => {
    const limit = Promise.withResolvers<void>();
    signal.addEventListener("abort", () => limit.reject(new Error("The wait ended.")));
    this.limits.push(limit);
    return limit.promise;
  });

  @TestMethod
  public sendsAClickInOrderThoughThePageGotItsReleaseFirst(): void {
    this.window("mouseDown");
    const isHeld = this.hold("mouseUp");
    this.relay("mouseDown");

    Assert.areEqual("true|mouseDown 10,20 left 1 shift,mouseUp 10,20 left 1 shift", [isHeld, this.sent.join(",")].join("|"));
  }

  @TestMethod
  public sendsADoubleClickInOrderWhenTheWindowGotBothPressesAndThePageBothReleases(): void {
    this.window("mouseDown", 1);
    this.hold("mouseUp", 1);
    this.window("mouseDown", 2);
    this.hold("mouseUp", 2);
    this.relay("mouseDown", 1);
    const first = this.sent.length;
    this.relay("mouseDown", 2);

    Assert.areEqual("2|mouseDown 1,mouseUp 1,mouseDown 2,mouseUp 2", [first, this.sent.map(t => `${t.split(" ")[0]} ${t.split(" ")[3]}`).join(",")].join("|"));
  }

  @TestMethod
  public sendsADragsMovesAfterItsPressWithTheButtonHeldAndWhatFollowsAfterThem(): void {
    this.window("mouseDown");
    const held = [this.hold("mouseMove", 0, "none"), this.hold("mouseMove", 0, "left", 30), this.hold("mouseUp", 1, "left", 40), this.hold("mouseMove", 0, "none", 50), this.hold("mouseEnter")];
    this.relay("mouseDown");
    const isHeldAfter = this.hold("mouseMove");

    Assert.areEqual("false,true,true,true,false,false|mouseDown 10,20 left 1 shift,mouseMove 30,20 left 0 shift+leftbuttondown,mouseUp 40,20 left 1 shift,mouseMove 50,20 left 0 shift",
      [[...held, isHeldAfter].join(","), this.sent.join(",")].join("|"));
  }

  @TestMethod
  public async sendsHeldInputAloneOnceTheWindowSaysThePressWasntForAView(): Promise<void> {
    this.window("mouseDown", 1, "right");
    this.hold("mouseDown", 1, "right");
    this.hold("mouseUp", 1, "right");
    this.window("mouseUp", 1, "right");
    this.hold("mouseMove", 0, "middle");
    await this.answerAsync(1);

    Assert.areEqual("mouseDown 10,20 right 1 ,mouseUp 10,20 right 1 ,mouseMove 10,20 middle 0 middlebuttondown", this.sent.join(","));
    await this.answerAsync(0);
    Assert.areEqual(3, this.sent.length);
  }

  @TestMethod
  public async waitsForNoAnswerForever(): Promise<void> {
    this.window("mouseDown");
    this.hold("mouseUp");
    this.limits.at(0)?.resolve();
    await this.settleAsync();
    this.window("mouseDown");
    this.hold("mouseUp");
    this.answers.at(1)?.reject(new Error("The window is gone."));
    await this.settleAsync();
    this.relay("mouseDown");

    Assert.areEqual("mouseUp 10,20 left 1 ,mouseUp 10,20 left 1 ,mouseDown 10,20 left 1 shift", this.sent.join(","));
  }

  @TestMethod
  public async sendsInputHeldInAFrameToItsPlaceInThePage(): Promise<void> {
    this.window("mouseDown");
    this.holdInFrame(this.view);
    this.relay("mouseDown");
    this.window("mouseDown");
    this.holdInFrame(this.view);
    await this.answerAsync(1, [{ id: 7, x: 90, y: 180 }]);
    const unattached = new FakePressTarget(null, this.sent);
    this.window("mouseDown");
    this.holdInFrame(unattached);
    this.order.relay(unattached, WebViewPressOrderTests.press("mouseDown", 1));
    await this.answerAsync(0, "none");

    Assert.areEqual("mouseDown 10,20,mouseUp 15,65,mouseUp 25,85,mouseDown 10,20,mouseUp 5,5", this.sent.map(t => t.split(" ").slice(0, 2).join(" ")).join(","));
  }

  @TestMethod
  public async dropsWhatWaitsForAViewThatIsGoneOrInAClosedWindowAndKeepsAnothersOrder(): Promise<void> {
    const other = new FakePressTarget(8, this.sent);
    this.window("mouseDown");
    this.hold("mouseUp");
    this.order.hold(other, WebViewPressOrderTests.input("mouseUp", 1, "left", 60));
    this.order.forget(this.view);
    await this.answerAsync(0);
    this.window("mouseDown");
    this.hold("mouseUp");
    this.order.clear();
    await this.answerAsync(1);

    Assert.areEqual("mouseUp 60,20 left 1 ", this.sent.join(","));
  }

  @TestMethod
  public holdsNothingWhileTheWindowOnlyHeardThePointerMove(): void {
    this.window("mouseMove");

    Assert.areEqual("false,0", [this.hold("mouseUp"), this.answers.length].join(","));
  }

  private window(type: string, clickCount: number = 1, button: string = "left"): void {
    this.order.noteWindow({ ...WebViewPressOrderTests.input(type, clickCount, button, 110), y: 220, globalX: 510, globalY: 620 }, () => {
      const answer = Promise.withResolvers<unknown>();
      this.answers.push(answer);
      return answer.promise;
    });
  }

  private hold(type: string, clickCount: number = 1, button: string = "left", x: number = 10): boolean {
    return this.order.hold(this.view, WebViewPressOrderTests.input(type, clickCount, button, x));
  }

  private holdInFrame(view: FakePressTarget): void {
    this.order.hold(view, { ...WebViewPressOrderTests.input("mouseUp", 1, "left", 5), y: 5, globalX: 515, globalY: 665 });
  }

  private relay(type: IWebViewMouseEvent["type"], clickCount: number = 1): void {
    this.order.relay(this.view, WebViewPressOrderTests.press(type, clickCount));
  }

  private async answerAsync(index: number, places: unknown = []): Promise<void> {
    this.answers.at(index)?.resolve(places);
    await this.settleAsync();
  }

  private settleAsync(): Promise<void> {
    return new Promise(resolve => {
      setImmediate(resolve);
    });
  }

  private static input(type: string, clickCount: number, button: string, x: number): IWebViewPointerEvent {
    return { type, clickCount, button, x, y: 20 };
  }

  private static press(type: IWebViewMouseEvent["type"], clickCount: number): IWebViewMouseEvent {
    return { type, x: 10, y: 20, button: "left", clickCount, modifiers: ["shift"] };
  }
}
