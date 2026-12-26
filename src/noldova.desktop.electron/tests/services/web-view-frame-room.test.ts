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
import { WebViewFrameRoom } from "../../src/services/web-view-frame-room.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewFrameRoomTests {
  private static readonly OWNERS: ReadonlyMap<unknown, number> = new Map([["middle", 1], ["inner", 2]]);

  private readonly guest: FakeWebViewContents = new FakeWebViewContents(5);
  private readonly room: WebViewFrameRoom = new WebViewFrameRoom();
  private readonly kept: Set<unknown> = new Set();

  public constructor() {
    const { replies } = this.guest.debugger;
    replies.set("DOM.getFrameOwner", params => Promise.resolve({ backendNodeId: WebViewFrameRoomTests.OWNERS.get(Reflect.get(params, "frameId")) }));
    replies.set("DOM.resolveNode", params => Promise.resolve({ object: { objectId: `owner-${String(Reflect.get(params, "backendNodeId"))}` } }));
    replies.set("Runtime.callFunctionOn", params => Promise.resolve({ result: { value: this.kept.has(Reflect.get(params, "objectId")) } }));
    this.room.note({ id: "main" }, { executionContextId: 1 });
    this.room.note({ id: "middle", parentId: "main" }, { executionContextId: 3 }, "a");
    this.room.note({ id: "inner", parentId: "middle" }, { executionContextId: 3 }, "b");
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

    Assert.areEqual(expected, await this.room.keepsAsync(this.guest, WebViewFrameRoomTests.move(session, 3)));
    Assert.areEqual(asked, places.join(","));
    Assert.areEqual(places.length, this.guest.debugger.methods().filter(t => t === "Runtime.releaseObjectGroup").length);
    const calls = this.guest.debugger.sent.filter(t => t.method === "Runtime.callFunctionOn").map(t => String(Reflect.get(t.params, "functionDeclaration")));
    Assert.isTrue(calls.length > 0 && calls.every(t => t === "function() { return globalThis.noldovaKeepsSideways(this, -20); }"));
  }

  @TestMethod
  public async keepsTheScrollOfAFrameItDoesntKnowAndOfOneWhosePageItDoesntKnow(): Promise<void> {
    this.room.note({ id: "lost", parentId: "gone" }, { executionContextId: 9 });
    const answers = [
      await this.room.keepsAsync(this.guest, WebViewFrameRoomTests.move("a", 1)),
      await this.room.keepsAsync(this.guest, WebViewFrameRoomTests.move(String.empty, 9)),
      await this.room.keepsAsync(this.guest, WebViewFrameRoomTests.move(String.empty, 1))
    ];
    this.room.reset();
    answers.push(await this.room.keepsAsync(this.guest, WebViewFrameRoomTests.move(String.empty, 1)));

    Assert.areEqual("true,true,false,true", answers.join(","));
    Assert.areEqual(0, this.guest.debugger.sent.length);
  }

  @TestMethod
  public async failsWhenAPageCantBeAskedAndLetsGoOfWhatItHeld(): Promise<void> {
    this.guest.debugger.replies.set("DOM.getFrameOwner", () => Promise.reject(new Error("The page has gone.")));
    this.guest.debugger.replies.set("Runtime.releaseObjectGroup", () => Promise.reject(new Error("The session has gone.")));

    await Assert.throwsAsync(() => this.room.keepsAsync(this.guest, WebViewFrameRoomTests.move("b", 3)), Error);

    Assert.areEqual("a DOM.getFrameOwner,a Runtime.releaseObjectGroup", this.guest.debugger.framed.join(","));
  }

  private static move(session: string, context: number): IWebViewSwipeMove {
    return { sideways: -20, down: 0, isFree: true, isInner: true, session, context };
  }
}
