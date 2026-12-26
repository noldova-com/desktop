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

import { WebViewPause } from "../../src/services/web-view-pause.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewPauseTests {
  private readonly clock: FakeClock = new FakeClock();
  private readonly guest: FakeWebViewContents = new FakeWebViewContents(5);
  private readonly logs: string[] = [];
  private readonly pause: WebViewPause = new WebViewPause("1", () => {
    this.stops += 1;
  }, (t, signal) => this.clock.waitAsync(t, signal), t => this.logs.push(t));
  private stops: number = 0;

  public constructor() {
    this.guest.debugger.attach("1.3");
  }

  @TestMethod
  public async listensInThePageAndItsFramesOfOtherSitesOnlyWhileItIsWatched(): Promise<void> {
    this.pause.start(this.guest);
    this.attach("frame-1", "iframe");
    this.attach("worker-1", "worker");
    this.receive("Target.attachedToTarget", { sessionId: "bare" });
    await yieldTurn();
    const before = this.takeSent();

    this.pause.watch(this.guest, true);
    this.pause.start(this.guest);
    const watched = this.takeSent();
    this.attach("frame-2", "iframe");
    await yieldTurn();
    const added = this.takeSent();
    this.receive("Target.detachedFromTarget", { sessionId: "frame-1" });
    this.pause.watch(this.guest, false);

    const watch = "Debugger.enable,Debugger.setBreakpointsActive,Debugger.setBlackboxPatterns";
    Assert.areEqual(String.empty, before);
    Assert.areEqual(`${[watch, watch, watch].join(",")}|${watch.split(",").map(t => `frame-1 ${t}`).join(",")}`, watched);
    Assert.areEqual(`${watch}|${watch.split(",").map(t => `frame-2 ${t}`).join(",")}`, added);
    Assert.areEqual("Debugger.disable,Debugger.disable|frame-2 Debugger.disable", this.takeSent());
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  public knowsThatThePageOrAFrameIsStoppedUntilEachGoesOnShowsAnotherPageOrIsGone(): void {
    this.receive("Debugger.paused", {});
    const unwatched = this.pause.isStopped;
    this.pause.watch(this.guest, true);
    const states: boolean[] = [];
    const steps: readonly (() => void)[] = [
      () => this.receive("Debugger.paused", {}),
      () => this.receive("Debugger.paused", {}, "frame-1"),
      () => this.receive("Debugger.resumed", {}),
      () => this.receive("Debugger.resumed", {}, "frame-1"),
      () => this.receive("Debugger.paused", {}),
      () => this.receive("Page.frameNavigated", { frame: { id: "b", parentId: "a" } }),
      () => this.receive("Page.frameNavigated", { frame: { id: "a" } }),
      () => this.receive("Debugger.paused", {}, "frame-1"),
      () => this.receive("Page.frameNavigated", {}),
      () => this.receive("Target.detachedFromTarget", { sessionId: "frame-1" }),
      () => this.receive("Debugger.paused", {}),
      () => this.pause.reset(),
      () => this.receive("Debugger.paused", {}),
      () => this.pause.watch(this.guest, false)
    ];

    for (const step of steps) {
      step();
      states.push(this.pause.isStopped);
    }

    Assert.isFalse(unwatched);
    Assert.areEqual("true,true,true,false,true,true,false,true,true,false,true,false,true,false", states.join(","));
    Assert.areEqual(6, this.stops);
  }

  @TestMethod
  @TestData("The page can't be debugged.", "Web view 1 can't tell whether its page is paused in the developer tools: Error: The page can't be debugged.")
  @TestData("Session with given id not found.", "")
  public async saysWhyItCantListenUnlessThePageOrFrameIsGone(reason: string, logged: string): Promise<void> {
    this.guest.debugger.replies.set("Debugger.enable", () => Promise.reject(new Error(reason)));

    this.pause.watch(this.guest, true);
    await yieldTurn();

    Assert.areEqual(logged, this.logs.join("|"));
  }

  @TestMethod
  public sendsNothingWithoutAPageThatCanAnswer(): void {
    const detached = new FakeWebViewContents(6);
    this.pause.watch(null, true);
    this.pause.watch(detached, true);
    this.guest.destroyed = true;
    this.pause.watch(this.guest, true);

    Assert.areEqual(0, detached.debugger.sent.length + this.guest.debugger.sent.length);
  }

  @TestMethod
  public async asksThePageAndItsFramesInTurnAndGoesOnWhenOneIsGone(): Promise<void> {
    const held = Promise.withResolvers<unknown>();
    this.attach("frame-1", "iframe");
    this.guest.debugger.replies.set("Runtime.evaluate", (_, session) => String.isNullOrWhitespace(session) ? held.promise : Promise.reject(new Error("Session with given id not found.")));
    this.pause.watch(this.guest, true);
    const order: number[] = [];

    const first = this.pause.askAsync(this.guest).then(() => order.push(1));
    this.guest.debugger.replies.clear();
    const second = this.pause.askAsync(this.guest).then(() => order.push(2));
    await yieldTurn();
    const during = `${order.length} ${this.pause.asksFirst}`;
    held.resolve({});
    await Promise.all([first, second]);
    this.pause.watch(this.guest, false);

    Assert.areEqual("0 true", during);
    Assert.areEqual("1,2 false", `${order.join(",")} ${this.pause.asksFirst}`);
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  @TestData("the frame goes")
  @TestData("the debugger goes")
  @TestData("the tools close")
  public async endsAQuestionThatGetsNoAnswerWhenItsFrameOrTheDebuggerGoesOrTheToolsClose(what: string): Promise<void> {
    const steps = new Map<string, () => void>([
      ["the frame goes", () => this.receive("Target.detachedFromTarget", { sessionId: "frame-1" })],
      ["the debugger goes", () => this.pause.reset()],
      ["the tools close", () => this.pause.watch(this.guest, false)]
    ]);
    this.attach("frame-1", "iframe");
    this.attach("frame-2", "iframe");
    this.leaveUnanswered("frame-1");
    this.pause.watch(this.guest, true);

    const asking = [this.pause.askAsync(this.guest), this.pause.askAsync(this.guest)];
    await yieldTurn();
    const during = this.pause.asksFirst;
    steps.get(what)?.();
    await Promise.all(asking);
    this.pause.watch(this.guest, false);

    Assert.areEqual("true false", `${during} ${this.pause.asksFirst}`);
  }

  @TestMethod
  public async leavesOutAFrameThatDoesntAnswerInTimeUntilItAnswers(): Promise<void> {
    this.attach("frame-1", "iframe");
    const held = this.leaveUnanswered("frame-1");
    this.pause.watch(this.guest, true);
    const countAsked = (): number => this.guest.debugger.framed.filter(t => t === "frame-1 Runtime.evaluate").length;

    const asking = this.pause.askAsync(this.guest);
    await yieldTurn();
    this.clock.advance(2000);
    await asking;
    await this.pause.askAsync(this.guest);
    const whileSilent = countAsked();
    held.resolve({});
    await yieldTurn();
    await this.pause.askAsync(this.guest);

    Assert.areEqual("1 2", `${whileSilent} ${countAsked()}`);
  }

  private leaveUnanswered(session: string): PromiseWithResolvers<unknown> {
    const held = Promise.withResolvers<unknown>();
    this.guest.debugger.replies.set("Runtime.evaluate", (_, asked) => asked === session ? held.promise : Promise.resolve({}));
    return held;
  }

  private attach(session: string, type: string): void {
    this.receive("Target.attachedToTarget", { sessionId: session, targetInfo: { type, targetId: session } });
  }

  private receive(method: string, params: object, session: string = String.empty): void {
    this.pause.receive(this.guest, method, params, session);
  }

  private takeSent(): string {
    const { sent, framed } = this.guest.debugger;
    const methods = sent.splice(0).map(t => t.method);
    return methods.length === 0 ? String.empty : `${methods.join(",")}|${framed.splice(0).join(",")}`;
  }
}
