/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import type { IWebViewWheelTurn } from "../../src/interfaces/i-web-view-wheel-turn.js";
import { WebViewWheelZoom } from "../../src/services/web-view-wheel-zoom.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";
import { FakeWheelPage } from "../fixtures/fake-wheel-page.fixture.js";

@TestClass
export class WebViewWheelZoomTests {
  private readonly guest: FakeWebViewContents = new FakeWebViewContents(5);
  private readonly turns: IWebViewWheelTurn[] = [];
  private readonly logs: string[] = [];
  private readonly zoom: WebViewWheelZoom = new WebViewWheelZoom("1", t => this.turns.push(t), t => this.logs.push(t));

  public constructor() {
    this.guest.debugger.replies.set("Page.createIsolatedWorld", () => Promise.resolve({ executionContextId: 7 }));
  }

  @TestMethod
  public async asksNothingOfAPageUntilCmdGoesDownAndOpensItsWorldOnce(): Promise<void> {
    this.show("main");
    this.show("child", "a", "main");
    await WebViewWheelZoomTests.drainAsync();
    const before = this.guest.debugger.sent.length;

    await this.holdAsync(true);
    await this.holdAsync(false);
    await this.holdAsync(true);

    Assert.areEqual(0, before);
    Assert.areEqual("Page.createIsolatedWorld 2,Runtime.addBinding 2,Runtime.evaluate 6", ["Page.createIsolatedWorld", "Runtime.addBinding", "Runtime.evaluate"].map(t => `${t} ${this.guest.debugger.methods().filter(u => u === t).length}`).join(","));
    Assert.areEqual("a Page.createIsolatedWorld,a Runtime.addBinding,a Runtime.evaluate,a Runtime.evaluate,a Runtime.evaluate", this.guest.debugger.framed.join(","));
    Assert.areEqual("7 true,7 true,7 false,7 false,7 true,7 true", this.holds());
    Assert.areEqual(JSON.stringify([{ frameId: "main", worldName: "noldova.wheel" }, { name: "noldovaNoteWheel", executionContextName: "noldova.wheel" }]),
      JSON.stringify(this.guest.debugger.sent.slice(0, 2).map(t => t.params)));
  }

  @TestMethod
  public async tellsADocumentThatComesWhileCmdIsDownAndNoneThatLeft(): Promise<void> {
    await this.holdAsync(true);
    this.show("main");
    await WebViewWheelZoomTests.drainAsync();
    const whileHeld = this.holds();
    await this.holdAsync(false);
    this.guest.debugger.sent.length = 0;
    this.show("child", "a", "main");
    this.show("other", "b", "main");
    this.zoom.receive(this.guest, "Page.frameDetached", { frameId: "child", reason: "remove" }, "a");
    this.zoom.receive(this.guest, "Target.detachedFromTarget", { sessionId: "b" }, String.empty);
    this.zoom.receive(this.guest, "Page.frameNavigated", {}, String.empty);
    await this.holdAsync(true);
    const afterLeaving = this.holds();
    this.zoom.reset();
    this.guest.debugger.sent.length = 0;
    await this.holdAsync(false);

    Assert.areEqual("7 true|7 true|", [whileHeld, afterLeaving, this.holds()].join("|"));
  }

  @TestMethod
  public async listensToNothingWhenCmdGoesUpBeforeThePagesWorldIsOpen(): Promise<void> {
    this.show("main");

    this.zoom.hold(this.guest, true);
    this.zoom.hold(this.guest, false);
    await WebViewWheelZoomTests.drainAsync();

    Assert.areEqual("7 false", this.holds());
  }

  @TestMethod
  public async asksNoPageThatHasGone(): Promise<void> {
    this.show("main");
    await this.holdAsync(true, null);
    this.guest.destroyed = true;
    await this.holdAsync(true);

    Assert.areEqual(0, this.guest.debugger.sent.length);
  }

  @TestMethod
  @TestData("Inspected target navigated or closed", "")
  @TestData("No frame for given id found", "")
  @TestData("Cannot find context with specified id", "")
  @TestData("refused", "Web view 1 doesn't hear the wheel while Cmd is down, so a page scrolls in place of zooming: Error: refused")
  public async logsOnlyWhyAPageThatIsStillThereDoesntHear(reason: string, expected: string): Promise<void> {
    this.guest.debugger.replies.set("Runtime.evaluate", () => Promise.reject(new Error(reason)));
    this.show("main");

    await this.holdAsync(true);

    Assert.areEqual(expected, this.logs.join("|"));
  }

  @TestMethod
  public takesOnlyItsOwnReports(): void {
    const turn = { down: 26, notches: -0.65, ratio: 2, time: 1000.5, busy: 3, isLate: true, isNew: true };
    const taken = [["Runtime.bindingCalled", "noldovaNoteWheel"], ["Runtime.bindingCalled", "noldovaNoteHistory"], ["Page.loadEventFired", "noldovaNoteWheel"]]
      .map(([method = String.empty, name]) => this.zoom.receive(this.guest, method, { name, payload: JSON.stringify(turn) }, String.empty));

    Assert.areEqual("true,false,false", taken.join(","));
    Assert.areEqual(JSON.stringify([turn]), JSON.stringify(this.turns));
  }

  @TestMethod
  public stopsAndReportsEachTurnOfTheWheelWhileCmdIsDownAndLeavesThePageAloneAfterwards(): void {
    const page = WebViewWheelZoomTests.open();
    page.hold(true);
    const first = page.turn(1000, { deltaY: 40, wheelDeltaY: -120 });
    const second = page.turn(1100, { deltaY: 2 });
    page.hold(false);
    const late = page.turn(1200, { deltaY: 5, metaKey: false });
    const stillHeard = page.listeners.length;
    page.rest();

    Assert.areEqual("true,true,true", [first, second, late].join(","));
    Assert.areEqual("[{\"down\":40,\"notches\":-1,\"ratio\":2,\"time\":1000,\"busy\":0,\"isLate\":false,\"isNew\":true},{\"down\":2,\"notches\":0,\"ratio\":2,\"time\":1100,\"busy\":83,\"isLate\":true,\"isNew\":false}]", `[${page.told.join(",")}]`);
    Assert.areEqual("1,0", [stillHeard, page.listeners.length].join(","));
    Assert.areEqual(JSON.stringify({ passive: false }), JSON.stringify(page.options));
  }

  @TestMethod
  public listensOnWhenCmdGoesDownAgainBeforeTheScrollEnds(): void {
    const page = WebViewWheelZoomTests.open();
    page.turn(1000, { deltaY: 2 });
    page.hold(false);
    page.hold(true);
    page.rest();
    const held = page.listeners.length;
    page.hold(false);
    page.hold(false);

    Assert.areEqual("1,0", `${held},${page.listeners.length}`);
  }

  @TestMethod
  @TestData("{\"isTrusted\":false}")
  @TestData("{\"cancelable\":false}")
  @TestData("{\"defaultPrevented\":true}")
  @TestData("{\"ctrlKey\":true}")
  @TestData("{\"metaKey\":false}")
  @TestData("{\"deltaX\":30}")
  public leavesAScrollToThePageThatItTakesThatBeganWithoutCmdOrThatGoesSideways(change: string): void {
    const page = WebViewWheelZoomTests.open();

    const isStopped = page.turn(1000, JSON.parse(change));

    Assert.areEqual("false,0", `${isStopped},${page.told.length}`);
  }

  @TestMethod
  public takesAGapForANewScrollOnlyOnceThePageWasFreeForIt(): void {
    const page = WebViewWheelZoomTests.open();
    page.turn(1000);
    const whileBusy = page.turn(1400, { metaKey: false });
    page.turn(1800);
    page.rest();
    const withoutCmd = page.turn(2200, { metaKey: false });
    page.turn(2300);

    Assert.areEqual("true,false", [whileBusy, withoutCmd].join(","));
    Assert.areEqual("true,false,true", page.told.map(t => /"isNew":(true|false)/.exec(t)?.[1]).join(","));
  }

  @TestMethod
  public holdsTheScrollWhenABusyPagesTimerRunsOutBeforeItHearsTheTurnThatWaits(): void {
    const page = WebViewWheelZoomTests.open();
    page.turn(1000);
    page.hold(false);
    page.runTimers();
    const waited = page.turn(1010, { metaKey: false });
    page.runTimers();
    page.turn(1020);
    page.rest();

    Assert.areEqual("true,0", `${waited},${page.listeners.length}`);
    Assert.areEqual("true,false", page.told.map(t => /"isNew":(true|false)/.exec(t)?.[1]).join(","));
  }

  @TestMethod
  public tellsOfANewScrollWithItsFirstTurnThatGoesSomewhere(): void {
    const page = WebViewWheelZoomTests.open();
    const isStopped = page.turn(1000, { deltaY: 0 });
    page.turn(1008);
    page.turn(1016);

    Assert.areEqual("true|true,false", `${isStopped}|${page.told.map(t => /"isNew":(true|false)/.exec(t)?.[1]).join(",")}`);
  }

  @TestMethod
  public keepsThePageStillButTellsNothingForATurnSidewaysInAScrollThatZooms(): void {
    const page = WebViewWheelZoomTests.open();
    page.turn(1000);

    const isStopped = page.turn(1010, { deltaX: 9, deltaY: 0 });

    Assert.areEqual("true,1", `${isStopped},${page.told.length}`);
  }

  private show(id: string, session: string = String.empty, parentId?: string): void {
    this.zoom.receive(this.guest, "Page.frameNavigated", { frame: { id, ...Object.isUndefined(parentId) ? {} : { parentId } } }, session);
  }

  private async holdAsync(isHeld: boolean, guest: FakeWebViewContents | null = this.guest): Promise<void> {
    this.zoom.hold(guest, isHeld);
    await WebViewWheelZoomTests.drainAsync();
  }

  private holds(): string {
    return this.guest.debugger.sent.filter(t => t.method === "Runtime.evaluate")
      .map(t => `${Reflect.get(t.params, "contextId")} ${/noldovaHoldWheel\((true|false)\);$/.exec(String(Reflect.get(t.params, "expression")))?.[1]}`).join(",");
  }

  private static open(): FakeWheelPage {
    const page = new FakeWheelPage();
    page.hold(true);
    return page;
  }

  private static async drainAsync(): Promise<void> {
    for (let turn = 0; turn < 10; turn += 1)
      await new Promise(resolve => setImmediate(resolve));
  }
}
