/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import type { IWebViewSwipeMove } from "../../src/interfaces/i-web-view-swipe-move.js";
import type { IWebViewPlace } from "../../src/interfaces/i-web-view-place.js";
import { WebViewFrameRoom } from "../../src/services/web-view-frame-room.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewFrameRoomTests {
  private static readonly OWNERS: ReadonlyMap<unknown, number> = new Map([["middle", 1], ["inner", 2], ["late", 3]]);

  private readonly guest: FakeWebViewContents = new FakeWebViewContents(5);
  private readonly room: WebViewFrameRoom = new WebViewFrameRoom();
  private readonly kept: Set<unknown> = new Set();

  public constructor() {
    const { replies } = this.guest.debugger;
    replies.set("DOM.getFrameOwner", params => Promise.resolve({ backendNodeId: WebViewFrameRoomTests.OWNERS.get(Reflect.get(params, "frameId")) }));
    replies.set("DOM.resolveNode", params => Promise.resolve({ object: { objectId: `owner-${String(Reflect.get(params, "backendNodeId"))}` } }));
    replies.set("Runtime.callFunctionOn", params => Promise.resolve({ result: { value: this.kept.has(Reflect.get(params, "objectId")) } }));
    this.show("main", null, String.empty, 1);
    this.show("middle", "main", "a", 3);
    this.show("inner", "middle", "b", 3);
  }

  @TestMethod
  @TestData("b", "", false, "a owner-2 3, owner-1 1")
  @TestData("b", "owner-2", true, "a owner-2 3")
  @TestData("b", "owner-1", true, "a owner-2 3, owner-1 1")
  @TestData("a", "owner-2", false, " owner-1 1")
  public async asksEachPageAroundTheFrameInItsOwnSessionUntilOneKeepsTheScroll(session: string, kept: string, expected: boolean, asked: string): Promise<void> {
    this.kept.add(kept);
    const places: string[] = [];
    const { replies } = this.guest.debugger;
    replies.set("DOM.resolveNode", (params, place) => {
      places.push(`${place ?? String.empty} owner-${String(Reflect.get(params, "backendNodeId"))} ${String(Reflect.get(params, "executionContextId"))}`);
      return Promise.resolve({ object: { objectId: `owner-${String(Reflect.get(params, "backendNodeId"))}` } });
    });

    Assert.areEqual(expected, await this.askAsync(session, 3));
    Assert.areEqual(asked, places.join(","));
    Assert.areEqual(places.length, this.guest.debugger.methods().filter(t => t === "Runtime.releaseObjectGroup").length);
    const calls = this.guest.debugger.sent.filter(t => t.method === "Runtime.callFunctionOn").map(t => String(Reflect.get(t.params, "functionDeclaration")));
    Assert.isTrue(calls.length > 0 && calls.every(t => t === "function() { return globalThis.noldovaKeepsSideways(this, -20, 1200); }"));
  }

  @TestMethod
  public async findsWhereAPlaceInAFrameIsInThePageThroughEachFrameAroundIt(): Promise<void> {
    const questions: string[] = [];
    this.guest.debugger.replies.set("Runtime.callFunctionOn", (params, session) => {
      questions.push(`${session ?? String.empty} ${String(Reflect.get(params, "objectId"))} ${String(Reflect.get(params, "functionDeclaration"))}`);
      return Promise.resolve({ result: { value: { x: questions.length * 10, y: questions.length * 100 } } });
    });

    const places = [await this.findPlaceAsync("b", 3), await this.findPlaceAsync(String.empty, 1), await this.findPlaceAsync("c", 3)];
    this.room.show("main", null, String.empty);
    this.show("new", "main", String.empty, 5);
    places.push(await this.findPlaceAsync(String.empty, 5));

    Assert.areEqual("20 200 1|6 4 1|none|none", places.map(t => Object.isNull(t) ? "none" : `${t.x} ${t.y} ${t.context}`).join("|"));
    Assert.areEqual("a owner-2 function() { return globalThis.noldovaFindPlace(this, 6, 4); }| owner-1 function() { return globalThis.noldovaFindPlace(this, 10, 100); }", questions.join("|"));
  }

  @TestMethod
  public async keepsTheScrollOfAFrameItDoesntKnowAndOfOneWhosePageItDoesntKnow(): Promise<void> {
    this.show("lost", "gone", String.empty, 9);
    const answers = [
      await this.askAsync("a", 1),
      await this.askAsync(String.empty, 9),
      await this.askAsync(String.empty, 1)
    ];
    this.room.reset();
    answers.push(await this.askAsync(String.empty, 1));

    Assert.areEqual("true,true,false,true", answers.join(","));
    Assert.areEqual(0, this.guest.debugger.sent.length);
  }

  @TestMethod
  public async failsWhenAPageCantBeAskedAndLetsGoOfWhatItHeld(): Promise<void> {
    this.guest.debugger.replies.set("DOM.getFrameOwner", () => Promise.reject(new Error("The page has gone.")));
    this.guest.debugger.replies.set("Runtime.releaseObjectGroup", () => Promise.reject(new Error("The session has gone.")));

    await Assert.throwsAsync(() => this.askAsync("b", 3), Error);

    Assert.areEqual("a DOM.getFrameOwner,a Runtime.releaseObjectGroup", this.guest.debugger.framed.join(","));
  }

  @TestMethod
  public async keepsTheScrollWhileThePageAroundAFrameHasNoWorldToAsk(): Promise<void> {
    this.room.show("main", null, String.empty);
    this.show("new", "main", String.empty, 5);

    Assert.isTrue(await this.askAsync(String.empty, 5));
    Assert.areEqual(0, this.guest.debugger.sent.length);
  }

  @TestMethod
  @TestData("the frame leaves", true, true)
  @TestData("the frame leaves another session", false, false)
  @TestData("the page around it leaves", true, true)
  @TestData("the session ends", true, true)
  @TestData("another session ends", false, false)
  @TestData("the page around it is replaced", true, true)
  public async forgetsAFrameThatHasGoneWithWhatIsInItAndTakesNoWorldThatComesLater(way: string, isForgotten: boolean, isLateRefused: boolean): Promise<void> {
    const late = this.room.show("late", "middle", "b");
    const ways: ReadonlyMap<string, () => void> = new Map([
      ["the frame leaves", (): void => {
        this.room.leave("inner", "b");
        this.room.leave("late", "b");
      }],
      ["the frame leaves another session", (): void => {
        this.room.leave("inner", "a");
        this.room.leave("late", "a");
        this.room.leave("unknown", "b");
      }],
      ["the page around it leaves", (): void => this.room.leave("middle", "a")],
      ["the session ends", (): void => this.room.endSession("b")],
      ["another session ends", (): void => this.room.endSession("c")],
      ["the page around it is replaced", (): void => this.show("middle", "main", "a", 4)]
    ]);

    ways.get(way)?.();
    this.room.note(late, { executionContextId: 8 });

    Assert.areEqual(isForgotten, await this.askAsync("b", 3));
    Assert.areEqual(isLateRefused, await this.askAsync("b", 8));
  }

  @TestMethod
  public async takesNoWorldOfADocumentThatAnotherReplaced(): Promise<void> {
    const old = this.room.show("inner", "middle", "b");
    this.show("inner", "middle", "b", 6);
    this.room.note(old, { executionContextId: 5 });

    Assert.areEqual("true,false", `${await this.askAsync("b", 5)},${await this.askAsync("b", 6)}`);
  }

  private show(id: string, parent: string | null, session: string, context: number): void {
    this.room.note(this.room.show(id, parent, session), { executionContextId: context });
  }

  private findPlaceAsync(session: string, context: number): Promise<IWebViewPlace | null> {
    return this.room.findPlaceAsync(this.guest, { turn: -1, scale: null, x: 6, y: 4, isNew: true, isInner: true, session, context });
  }

  private askAsync(session: string, context: number): Promise<boolean> {
    const move: IWebViewSwipeMove = { sideways: -20, down: 0, isFree: true, isInner: true, session, context };
    return this.room.keepsAsync(this.guest, move, 1200);
  }
}
