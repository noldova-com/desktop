/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import type { IWebViewMagnifyMove } from "../../src/interfaces/i-web-view-magnify-move.js";
import type { IWebViewPlace } from "../../src/interfaces/i-web-view-place.js";
import { WebViewMagnify } from "../../src/services/web-view-magnify.js";
import { FakeMagnifyPage } from "../fixtures/fake-magnify-page.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewMagnifyTests {
  private static readonly TWICE: number = -100 * Math.LN2;

  private readonly guest: FakeWebViewContents = new FakeWebViewContents(5);
  private readonly logs: string[] = [];
  private readonly asked: IWebViewMagnifyMove[] = [];
  private isAllowed: boolean = true;
  private found: Promise<IWebViewPlace | null> = Promise.resolve(null);
  private readonly magnify: WebViewMagnify = new WebViewMagnify("1", true, () => this.isAllowed, t => this.logs.push(t));

  @TestMethod
  public letsEachNewPageGrowAndNothingElseThatIsShown(): void {
    this.magnify.begin(this.guest);
    this.receive("Page.frameNavigated", { frame: { id: "main" } });
    this.receive("Page.frameNavigated", { frame: { id: "child", parentId: "main" } });
    this.receive("Page.frameNavigated", {});
    this.receive("Page.frameNavigated", { frame: { id: "main" } }, "a");

    Assert.areEqual("4,4", this.guest.magnifies.join(","));
    Assert.areEqual(0, this.guest.debugger.sent.length);
  }

  @TestMethod
  public leavesTheLimitsOfAPageAloneWhereItIsNotOffered(): void {
    const magnify = new WebViewMagnify("1", false, () => true, t => this.logs.push(t));

    magnify.begin(this.guest);
    const isTaken = magnify.receive(this.guest, "Runtime.bindingCalled", WebViewMagnifyTests.report(WebViewMagnifyTests.TWICE, { isNew: true }), String.empty, () => this.found);

    Assert.areEqual("true,1,0,0", [isTaken, magnify.scale, this.guest.magnifies.length, this.guest.debugger.sent.length].join(","));
  }

  @TestMethod
  public holdsThePlaceUnderTheFingersOnceAndThenScalesThePageWithEachTurn(): void {
    const taken = [this.turn(WebViewMagnifyTests.TWICE, { isNew: true }), this.turn(WebViewMagnifyTests.TWICE), this.turn(WebViewMagnifyTests.TWICE)];

    Assert.areEqual("true,true,true", taken.join(","));
    Assert.areEqual(4, this.magnify.scale);
    Assert.areEqual("7 noldovaHoldView(60, 40)|scale 2|7 noldovaPlaceView(2)|scale 4|7 noldovaPlaceView(4)", this.describe());
  }

  @TestMethod
  @TestData("", 2, 1, "scale 4")
  @TestData("", null, 1, "scale 4")
  @TestData("a", 2, 1, "scale 2.828427")
  @TestData("", 2, 0.5, "scale 2.828427")
  @TestData("a", 2, 2, "scale 4")
  public givesBackThePagesZoomAndSizeThatTheEngineDividesATurnByButNoSizeInAnotherSitesFrame(session: string, scale: number | null, zoom: number, expected: string): void {
    this.turn(WebViewMagnifyTests.TWICE, { isNew: true });
    this.guest.debugger.sent.length = 0;
    this.guest.zoomFactor = zoom;
    const report = { turn: WebViewMagnifyTests.TWICE / 2, x: 60, y: 40, isNew: false, isInner: true, ...Object.isNull(scale) ? {} : { scale } };

    this.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", executionContextId: 7, payload: JSON.stringify(report) }, session);

    Assert.areEqual(expected, this.describe().split("|")[0]);
  }

  @TestMethod
  public neverMakesThePageSmallerThanItsNormalSize(): void {
    this.turn(-WebViewMagnifyTests.TWICE, { isNew: true });
    this.turn(WebViewMagnifyTests.TWICE, { isNew: true });
    this.turn(-WebViewMagnifyTests.TWICE * 5);

    Assert.areEqual("7 noldovaHoldView(60, 40)|scale 2|7 noldovaPlaceView(2)|scale 1|7 noldovaPlaceView(1)", this.describe());
  }

  @TestMethod
  public async waitsForThePlaceOfAFrameInThePageAndThenShowsAllItsTurnsAtOnce(): Promise<void> {
    this.found = Promise.resolve({ x: 260, y: 90, context: 3 });

    this.turn(WebViewMagnifyTests.TWICE / 2, { isNew: true, isInner: true }, "a");
    this.turn(WebViewMagnifyTests.TWICE / 2, { isInner: true }, "a");
    const before = this.describe();
    await WebViewMagnifyTests.settleAsync();

    Assert.areEqual("", before);
    Assert.areEqual(JSON.stringify([{ turn: WebViewMagnifyTests.TWICE / 2, scale: 1, x: 60, y: 40, isNew: true, isInner: true, session: "a", context: 7 }]), JSON.stringify(this.asked));
    Assert.areEqual("3 noldovaHoldView(260, 90)|scale 2|3 noldovaPlaceView(2)", this.describe());
  }

  @TestMethod
  @TestData("a newer gesture", "7 noldovaHoldView(60, 40)|scale 4|7 noldovaPlaceView(4)")
  @TestData("a new page", "")
  @TestData("an agent's input", "")
  @TestData("the page is gone", "")
  @TestData("no such frame", "")
  public async leavesThePageAsItIsWhenAFramesPlaceComesTooLate(way: string, expected: string): Promise<void> {
    this.found = Promise.resolve(way === "no such frame" ? null : { x: 260, y: 90, context: 3 });
    this.turn(WebViewMagnifyTests.TWICE, { isNew: true, isInner: true }, "a");
    const ways: ReadonlyMap<string, () => void> = new Map([
      ["a newer gesture", (): void => void this.turn(WebViewMagnifyTests.TWICE * 2, { isNew: true })],
      ["a new page", (): void => void this.receive("Page.frameNavigated", { frame: { id: "main" } })],
      ["an agent's input", (): void => {
        this.isAllowed = false;
        this.turn(WebViewMagnifyTests.TWICE, { isInner: true }, "a");
      }],
      ["the page is gone", (): void => {
        this.guest.destroyed = true;
      }]
    ]);

    ways.get(way)?.();
    await WebViewMagnifyTests.settleAsync();

    Assert.areEqual(expected, this.describe());
    Assert.areEqual(0, this.logs.length);
  }

  @TestMethod
  public takesItsOwnReportsOnlyAndNoneWhileAnAgentUsesThePage(): void {
    this.isAllowed = false;
    const taken = [
      this.turn(WebViewMagnifyTests.TWICE, { isNew: true }),
      this.receive("Runtime.bindingCalled", { ...WebViewMagnifyTests.report(WebViewMagnifyTests.TWICE), name: "noldovaNoteWheel" }),
      this.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", executionContextId: 7, payload: JSON.stringify({ press: "back", isTaken: false }) }),
      this.receive("Page.loadEventFired", {})
    ];
    this.isAllowed = true;
    this.turn(WebViewMagnifyTests.TWICE);

    Assert.areEqual("true,false,false,false", taken.join(","));
    Assert.areEqual("1,0", [this.magnify.scale, this.guest.debugger.sent.length].join(","));
  }

  @TestMethod
  public goesBackToTheNormalSizeWhenAskedAlsoWhereItKnowsOfNoOtherSize(): void {
    this.turn(WebViewMagnifyTests.TWICE, { isNew: true });
    this.receive("Page.frameNavigated", { frame: { id: "main" } });
    const afterPage = this.magnify.scale;
    this.guest.debugger.sent.length = 0;
    this.magnify.reset(this.guest);
    this.turn(WebViewMagnifyTests.TWICE, { isNew: true });
    this.magnify.reset(null);
    this.guest.destroyed = true;
    this.magnify.reset(this.guest);
    const whileGone = this.guest.debugger.sent.length;
    this.guest.destroyed = false;
    this.magnify.reset(this.guest);
    new WebViewMagnify("1", false, () => true, t => this.logs.push(t)).reset(this.guest);

    Assert.areEqual("1,4,1", [afterPage, whileGone, this.magnify.scale].join(","));
    Assert.areEqual("scale 1|7 noldovaHoldView(60, 40)|scale 2|7 noldovaPlaceView(2)|scale 1", this.describe());
  }

  @TestMethod
  @TestData("", 2, 1, "scale 4")
  @TestData("a", null, 2, "scale 4")
  @TestData("", 1, 3, "scale 2")
  public goesOnFromTheSizeThePageItselfHasWhenTheFingersTouchAgain(session: string, scale: number | null, shown: number, expected: string): void {
    const isTaken = this.tell(shown);
    const told = this.magnify.scale;
    const turn = Object.isNull(scale) ? WebViewMagnifyTests.TWICE : WebViewMagnifyTests.TWICE / scale;

    this.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", executionContextId: 7, payload: JSON.stringify({ turn, x: 60, y: 40, isNew: true, isInner: false, ...Object.isNull(scale) ? {} : { scale } }) }, session);

    Assert.areEqual(`true,${shown}`, [isTaken, told].join(","));
    Assert.areEqual(expected, this.describe().split("|")[1]);
  }

  @TestMethod
  public hearsThePagesSizeWhileAnAgentUsesItAndLetsNoLateOneChangeAGesture(): void {
    this.isAllowed = false;
    this.tell(3);
    const whileAgent = this.magnify.scale;
    this.isAllowed = true;
    this.tell(1);

    this.turn(WebViewMagnifyTests.TWICE, { isNew: true });
    this.turn(WebViewMagnifyTests.TWICE / 2, { scale: 2 });
    this.tell(2);
    this.turn(-WebViewMagnifyTests.TWICE / 4, { scale: 2 });

    Assert.areEqual(3, whileAgent);
    Assert.areEqual("scale 2|scale 4|scale 2.828427", this.describe().split("|").filter(t => t.startsWith("scale")).join("|"));
  }

  @TestMethod
  public tellsTheSizeOfThePageOnlyWhenItIsAnotherAndNoneOfAFrame(): void {
    const page = new FakeMagnifyPage();
    const restored = new FakeMagnifyPage();
    const kept = new FakeMagnifyPage();
    const inner = new FakeMagnifyPage(true);

    page.show(1, "frame");
    page.show(2, "resize");
    page.show(2, "resize");
    page.show(1, "resize");
    restored.show(2, "pageshow");
    kept.show(3, "frame");
    for (const type of ["frame", "pageshow", "resize"])
      inner.show(2, type);

    Assert.areEqual("{\"shown\":2}{\"shown\":1}|{\"shown\":2}|{\"shown\":3}|", [page, restored, kept, inner].map(t => t.told.join(String.empty)).join("|"));
  }

  @TestMethod
  @TestData("Cannot find context with specified id", false, "")
  @TestData("refused", false, "Web view 1 doesn't magnify its page: Error: refused")
  @TestData("Could not find object with given id", true, "")
  @TestData("refused", true, "Web view 1 doesn't magnify its page: Error: refused")
  public async logsOnlyWhyAPageThatIsStillThereStaysAsItIs(reason: string, isInner: boolean, expected: string): Promise<void> {
    if (isInner)
      this.found = Promise.reject(new Error(reason));
    else
      this.guest.debugger.replies.set("Runtime.evaluate", () => Promise.reject(new Error(reason)));

    this.turn(WebViewMagnifyTests.TWICE, { isNew: true, isInner });
    await WebViewMagnifyTests.settleAsync();

    Assert.areEqual(expected, this.logs.join("|"));
  }

  @TestMethod
  public keepsThePlaceThatIsHeldUnderTheFingersAtEachScale(): void {
    const page = new FakeMagnifyPage();
    page.hold(60, 40);

    for (const scale of [2, 4, 1])
      page.place(scale);
    Object.assign(page.view, { scale: 2, offsetLeft: 30, offsetTop: 20 });
    page.hold(60, 40);
    page.place(4);

    Assert.areEqual("-110px 0px 0px -25px|-120px 0px 0px -40px|-90px 0px 0px 5px|-120px 0px 0px -40px", page.margins.join("|"));
  }

  @TestMethod
  public tellsEachTurnOfTheFingersInAFrameTooAndWhichOneBeginsAGesture(): void {
    const page = new FakeMagnifyPage();
    const inner = new FakeMagnifyPage(true);

    page.pinch(1000, -10, { defaultPrevented: true });
    page.pinch(1010, -11);
    page.pinch(1210, -12);
    page.pinch(1411, -13);
    page.view.scale = 2;
    page.pinch(1430, 15);
    inner.pinch(1000, -14);

    Assert.areEqual("-11 60 40 true false 1|-12 60 40 false false 1|-13 60 40 true false 1|15 60 40 false false 2|-14 60 40 true true none", [...page.told, ...inner.told].map(t => {
      const report = JsonReader.parse(t);
      return [...["turn", "x", "y"].map(name => report.readNumber(name)), report.readBoolean("isNew"), report.readBoolean("isInner"), report.hasField("scale") ? report.readNumber("scale") : "none"].join(" ");
    }).join("|"));
  }

  @TestMethod
  public leavesOtherTurnsAndThoseAPageTakesToThePage(): void {
    const page = new FakeMagnifyPage();

    page.pinch(1000, -10, { isTrusted: false });
    page.pinch(1010, -10, { ctrlKey: false });
    page.pinch(1020, -10, { defaultPrevented: true });

    Assert.areEqual(0, page.told.length);
  }

  @TestMethod
  public findsAPlaceInAFrameWithItsBorderPaddingAndSizeOnThePage(): void {
    Assert.areEqual("{\"x\":246,\"y\":68}", JSON.stringify(new FakeMagnifyPage().find(60, 40)));
  }

  @TestMethod
  @TestData("ltr", "horizontal-tb", "start", "start")
  @TestData("rtl", "horizontal-tb", "start", "end")
  @TestData("ltr", "vertical-rl", "end", "start")
  public putsThePlaceAtTheViewsCornerWithoutAChangeThePageSees(direction: string, writingMode: string, block: string, inline: string): void {
    const page = new FakeMagnifyPage();
    Object.assign(page.style, { direction, writingMode });

    page.hold(60, 40);
    page.place(2);
    new FakeMagnifyPage(false, false).place(2);

    Assert.areEqual([
      "hold {\"scrollMargin\":\"-110px 0px 0px -25px\",\"scrollPadding\":\"0px\",\"scrollSnapType\":\"none\"} 2", "pause",
      `scroll {"block":"${block}","inline":"${inline}","behavior":"instant"}`, "cancel"
    ].join("|"), page.steps.join("|"));
  }

  private receive(method: string, params: object, session: string = String.empty): boolean {
    return this.magnify.receive(this.guest, method, params, session, move => {
      this.asked.push(move);
      return this.found;
    });
  }

  private turn(turn: number, change: JsonObject = {}, session: string = String.empty): boolean {
    return this.receive("Runtime.bindingCalled", WebViewMagnifyTests.report(turn, change), session);
  }

  private tell(shown: number): boolean {
    return this.receive("Runtime.bindingCalled", { name: "noldovaNoteHistory", executionContextId: 7, payload: JSON.stringify({ shown }) });
  }

  private describe(): string {
    return this.guest.debugger.sent.map(({ params }) => {
      const command = JsonReader.fromValue(params);
      return command.hasField("pageScaleFactor") ? `scale ${command.readNumber("pageScaleFactor")}` : `${command.readNumber("contextId")} ${command.readString("expression")}`;
    }).join("|").replaceAll(/\d+\.\d+/gu, t => String(Math.round(Number(t) * 1e6) / 1e6));
  }

  private static report(turn: number, change: JsonObject = {}): object {
    return { name: "noldovaNoteHistory", executionContextId: 7, payload: JSON.stringify({ turn, scale: 1, x: 60, y: 40, isNew: false, isInner: false, ...change }) };
  }

  private static settleAsync(): Promise<void> {
    return new Promise(resolve => setImmediate(resolve));
  }
}
