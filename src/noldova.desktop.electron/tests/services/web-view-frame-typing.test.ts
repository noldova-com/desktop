/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { setImmediate as yieldTurn } from "node:timers/promises";

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { WebViewPrivacy } from "@noldova/desktop.protocol";

import { WebViewFrameSessions } from "../../src/services/web-view-frame-sessions.js";
import { WebViewFrameTyping } from "../../src/services/web-view-frame-typing.js";
import { WebViewPrintGuard } from "../../src/services/web-view-print-guard.js";
import { WebViewPrivacyGuard } from "../../src/services/web-view-privacy-guard.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";
import { FocusPathFixture } from "../fixtures/focus-path.fixture.js";

@TestClass
export class WebViewFrameTypingTests {
  private static readonly KEY: string = "Input.dispatchKeyEvent";
  private static readonly TEXT: string = "Input.insertText";
  private static readonly TREE: string = "Page.getFrameTree";

  private readonly clock: FakeClock = new FakeClock();
  private readonly guest: FakeWebViewContents = new FakeWebViewContents(5);
  private readonly sessions: WebViewFrameSessions = new WebViewFrameSessions("1",
    new WebViewPrivacyGuard("1", () => new WebViewPrivacy(), (t, signal) => this.clock.waitAsync(t, signal), () => undefined),
    new WebViewPrintGuard("1", "key-1", (t, signal) => this.clock.waitAsync(t, signal), () => undefined, true), () => undefined);
  private readonly toPage: string[] = [];
  private readonly outcomes: string[] = [];
  private readonly typing: WebViewFrameTyping = new WebViewFrameTyping(this.sessions, () => this.isLeaving, (_, _method, params) => {
    this.toPage.push(Object.values(params).join(" "));
    return Promise.resolve({});
  });
  private isLeaving: boolean = false;

  @TestMethod
  public async sendsAKeyUpWhereItsKeyWentDownWithoutLookingForTheFocusAgain(): Promise<void> {
    this.attach("a");
    this.focus([]);

    await this.send("rawKeyDown", "Enter");
    this.focus([{ nodeName: "IFRAME", frameId: "frame-a" }]);
    await this.send("rawKeyDown", "k");
    this.guest.debugger.replies.set(WebViewFrameTypingTests.TREE, () => Promise.withResolvers<unknown>().promise);
    await this.send("keyUp", "Enter");
    await this.send("keyUp", "k");

    Assert.areEqual("rawKeyDown Enter,keyUp Enter", this.toPage.join(","));
    Assert.areEqual("rawKeyDown k,keyUp k", this.readFramed().join(","));
  }

  @TestMethod
  public async knowsAKeyUpByItsCodeWhenShiftWasLetGoInBetween(): Promise<void> {
    this.attach("a");
    this.focus([{ nodeName: "IFRAME", frameId: "frame-a" }]);

    await this.sendCoded("keyDown", "A", "KeyA");
    this.focus([]);
    await this.sendCoded("keyUp", "a", "KeyA");

    Assert.areEqual("keyDown A KeyA,keyUp a KeyA", this.readFramed().join(","));
  }

  @TestMethod
  public async looksForTheFocusForAKeyUpWhoseFrameHasGone(): Promise<void> {
    this.attach("a");
    this.attach("b");
    this.focus([{ nodeName: "IFRAME", frameId: "frame-a" }]);
    await this.send("rawKeyDown", "k");
    this.end("a");
    this.focus([]);

    await this.send("char", "k");
    await this.send("keyUp", "k");
    await this.send("keyUp", "k");

    Assert.areEqual("char k,keyUp k,keyUp k", this.toPage.join(","));
  }

  @TestMethod
  public async sendsKeysToThePageThatHasAskedForItsNextDocumentWithoutLookingForTheFocus(): Promise<void> {
    this.attach("a");
    this.guest.debugger.replies.set(WebViewFrameTypingTests.TREE, () => Promise.withResolvers<unknown>().promise);

    const looking = this.send("rawKeyDown", "a");
    await yieldTurn();
    this.typing.noteLeave();
    await looking;
    this.isLeaving = true;
    await this.send("rawKeyDown", "b");

    Assert.areEqual("rawKeyDown a,rawKeyDown b", this.toPage.join(","));
    Assert.areEqual(1, this.guest.debugger.methods().filter(t => t === WebViewFrameTypingTests.TREE).length);
  }

  @TestMethod
  public async neverSendsATextThatWaitsForAPageThatIsLeftToTheNextOne(): Promise<void> {
    this.attach("a");
    this.isLeaving = true;
    this.guest.debugger.replies.set(WebViewFrameTypingTests.TREE, () => Promise.withResolvers<unknown>().promise);

    const text = this.type("late");
    this.typing.noteLeave();
    await yieldTurn();
    this.typing.reset();
    await text;

    Assert.areEqual("Error: The page changed before it took the input.", this.outcomes.join(","));
    Assert.areEqual(0, this.toPage.length);
  }

  @TestMethod
  public async goesOnOnceACallEndsAndNeverSendsOneThatEndedWhileItWaited(): Promise<void> {
    this.attach("a");
    this.focus([{ nodeName: "IFRAME", frameId: "frame-a" }]);
    this.guest.debugger.replies.set(WebViewFrameTypingTests.KEY, () => Promise.withResolvers<unknown>().promise);
    const hung = new AbortController();
    const waiting = new AbortController();

    void this.send("rawKeyDown", "a", hung.signal);
    const second = this.type("ended", waiting.signal);
    const third = this.type("kept");
    await yieldTurn();
    waiting.abort();
    await second;
    const before = this.readFramed().join(",");
    hung.abort();
    await third;

    Assert.areEqual("rawKeyDown a", before);
    Assert.areEqual("rawKeyDown a,kept", this.readFramed().join(","));
  }

  @TestMethod
  public async keepsTheOrderWhenTheLastFrameGoesWhileKeysWait(): Promise<void> {
    this.attach("a");
    this.focus([]);

    const waiting = [this.send("rawKeyDown", "a"), this.send("rawKeyDown", "b")];
    this.end("a");
    waiting.push(this.type("c"));
    await Promise.all(waiting);
    void this.type("d");

    Assert.areEqual("rawKeyDown a,rawKeyDown b,c,d", this.toPage.join(","));
  }

  @TestMethod
  public async startsAnewOnAnotherPageAfterAKeyThatWasNeverAnswered(): Promise<void> {
    this.attach("a");
    this.focus([{ nodeName: "IFRAME", frameId: "frame-a" }]);
    this.guest.debugger.replies.set(WebViewFrameTypingTests.KEY, () => Promise.withResolvers<unknown>().promise);

    const old = [this.send("rawKeyDown", "a"), this.type("old")];
    await yieldTurn();
    this.typing.reset();
    await Promise.all(old);
    await this.type("new");

    Assert.areEqual("Error: The page changed before it answered; the input may have been taken.,Error: The page changed before it took the input.,sent", this.outcomes.join(","));
    Assert.areEqual("rawKeyDown a,new", this.readFramed().join(","));
  }

  @TestMethod
  public async looksForTheFocusForAKeyUpWhoseKeyWentDownOnTheEarlierPage(): Promise<void> {
    this.attach("a");
    this.focus([]);

    await this.send("rawKeyDown", "Enter");
    this.typing.reset();
    this.focus([{ nodeName: "IFRAME", frameId: "frame-a" }]);
    await this.send("keyUp", "Enter");

    Assert.areEqual("rawKeyDown Enter", this.toPage.join(","));
    Assert.areEqual("keyUp Enter", this.readFramed().join(","));
  }

  @TestMethod
  public async failsAKeyWhoseSearchFails(): Promise<void> {
    this.attach("a");
    this.guest.debugger.replies.set(WebViewFrameTypingTests.TREE, () => Promise.reject(new Error("No tree.")));
    const ended = new AbortController();
    ended.abort(new Error("Ended."));

    await this.send("rawKeyDown", "a");
    await this.send("rawKeyDown", "b", ended.signal);

    Assert.areEqual("Error: No tree.,Error: Ended.", this.outcomes.join(","));
    Assert.areEqual(0, this.toPage.length);
  }

  private attach(session: string): void {
    this.sessions.receive(this.guest, "Target.attachedToTarget", { sessionId: session, targetInfo: { type: "iframe", targetId: `frame-${session}` } }, "https://example.com/", String.empty);
  }

  private end(session: string): void {
    this.sessions.receive(this.guest, "Target.detachedFromTarget", { sessionId: session }, "https://example.com/", String.empty);
  }

  private focus(path: readonly JsonObject[]): void {
    FocusPathFixture.install(this.guest.debugger, path);
  }

  private send(type: string, key: string, ended: AbortSignal = new AbortController().signal): Promise<void> {
    return this.noteAsync(this.typing.sendAsync(this.guest, WebViewFrameTypingTests.KEY, { type, key }, ended, () => undefined));
  }

  private sendCoded(type: string, key: string, code: string): Promise<void> {
    return this.noteAsync(this.typing.sendAsync(this.guest, WebViewFrameTypingTests.KEY, { type, key, code }, new AbortController().signal, () => undefined));
  }

  private type(text: string, ended: AbortSignal = new AbortController().signal): Promise<void> {
    return this.noteAsync(this.typing.sendAsync(this.guest, WebViewFrameTypingTests.TEXT, { text }, ended, () => undefined));
  }

  private noteAsync(sent: Promise<unknown>): Promise<void> {
    return sent.then(() => void this.outcomes.push("sent"), (error: unknown) => void this.outcomes.push(String(error)));
  }

  private readFramed(): readonly string[] {
    return this.guest.debugger.sent.filter(t => t.method.startsWith("Input.")).map(t => Object.values(t.params).join(" "));
  }
}
