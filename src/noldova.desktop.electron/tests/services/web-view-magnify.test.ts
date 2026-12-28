/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewMagnify } from "../../src/services/web-view-magnify.js";
import { FakeMagnifyPage } from "../fixtures/fake-magnify-page.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewMagnifyTests {
  private readonly guest: FakeWebViewContents = new FakeWebViewContents(5);
  private readonly logs: string[] = [];
  private isAllowed: boolean = true;
  private readonly magnify: WebViewMagnify = new WebViewMagnify("1", true, () => this.isAllowed, t => this.logs.push(t));

  @TestMethod
  public async hearsTheFingersInAWorldOfItsOwnAndLetsEachNewPageGrow(): Promise<void> {
    await this.magnify.hearAsync(this.guest);
    this.receive("Page.frameNavigated", { frame: { id: "main" } });
    this.receive("Page.frameNavigated", { frame: { id: "child", parentId: "main" } });
    this.receive("Page.frameNavigated", {});
    this.receive("Page.frameNavigated", { frame: { id: "main" } }, "a");

    Assert.areEqual("4,4", this.guest.magnifies.join(","));
    Assert.areEqual("Runtime.addBinding,Page.addScriptToEvaluateOnNewDocument", this.guest.debugger.methods().join(","));
    Assert.areEqual(JSON.stringify({ name: "noldovaNoteMagnify", executionContextName: "noldova.magnify" }), JSON.stringify(this.guest.debugger.sent[0]?.params));
    Assert.areEqual("noldova.magnify true", ["worldName", "runImmediately"].map(t => String(Reflect.get(this.guest.debugger.sent[1]?.params ?? {}, t))).join(" "));
  }

  @TestMethod
  public async leavesThePageAloneWhereItIsNotOffered(): Promise<void> {
    const magnify = new WebViewMagnify("1", false, () => true, t => this.logs.push(t));

    await magnify.hearAsync(this.guest);
    const isTaken = magnify.receive(this.guest, "Runtime.bindingCalled", WebViewMagnifyTests.report(2), String.empty);

    Assert.areEqual("false,1,0,0", [isTaken, magnify.scale, this.guest.magnifies.length, this.guest.debugger.sent.length].join(","));
  }

  @TestMethod
  public scalesThePageAndPutsItWhereTheFingersAreInOneGo(): void {
    const isTaken = this.receive("Runtime.bindingCalled", WebViewMagnifyTests.report(2));

    Assert.isTrue(isTaken);
    Assert.areEqual(2, this.magnify.scale);
    Assert.areEqual(JSON.stringify([
      ["Emulation.setPageScaleFactor", { pageScaleFactor: 2 }],
      ["Runtime.evaluate", { expression: "noldovaPlaceView(30, 20)", contextId: 7, silent: true }]
    ]), JSON.stringify(this.guest.debugger.sent.map(t => [t.method, t.params])));
  }

  @TestMethod
  public takesItsOwnReportsOnlyAndNoneWhileAnAgentUsesThePage(): void {
    this.isAllowed = false;
    const taken = [
      this.receive("Runtime.bindingCalled", WebViewMagnifyTests.report(2)),
      this.receive("Runtime.bindingCalled", { ...WebViewMagnifyTests.report(2), name: "noldovaNoteWheel" }),
      this.receive("Runtime.bindingCalled", WebViewMagnifyTests.report(2), "a"),
      this.receive("Page.loadEventFired", {})
    ];

    Assert.areEqual("true,false,false,false", taken.join(","));
    Assert.areEqual("1,0", [this.magnify.scale, this.guest.debugger.sent.length].join(","));
  }

  @TestMethod
  public goesBackToTheNormalSizeOnceWhenAskedAndWithEachNewPage(): void {
    this.receive("Runtime.bindingCalled", WebViewMagnifyTests.report(2));
    this.receive("Page.frameNavigated", { frame: { id: "main" } });
    const afterPage = this.magnify.scale;
    this.magnify.reset(this.guest);
    this.receive("Runtime.bindingCalled", WebViewMagnifyTests.report(3));
    this.guest.debugger.sent.length = 0;
    this.magnify.reset(null);
    this.guest.destroyed = true;
    this.magnify.reset(this.guest);
    const whileGone = this.guest.debugger.sent.length;
    this.guest.destroyed = false;
    this.magnify.reset(this.guest);
    this.magnify.reset(this.guest);

    Assert.areEqual("1,0,1", [afterPage, whileGone, this.magnify.scale].join(","));
    Assert.areEqual("[[\"Emulation.setPageScaleFactor\",{\"pageScaleFactor\":1}]]", JSON.stringify(this.guest.debugger.sent.map(t => [t.method, t.params])));
  }

  @TestMethod
  @TestData("Cannot find context with specified id", "")
  @TestData("refused", "Web view 1 doesn't magnify its page: Error: refused")
  public async logsOnlyWhyAPageThatIsStillThereStaysAsItIs(reason: string, expected: string): Promise<void> {
    this.guest.debugger.replies.set("Runtime.evaluate", () => Promise.reject(new Error(reason)));

    this.receive("Runtime.bindingCalled", WebViewMagnifyTests.report(2));
    await new Promise(resolve => setImmediate(resolve));

    Assert.areEqual(expected, this.logs.join("|"));
  }

  @TestMethod
  public keepsThePlaceUnderTheFingersWhileThePageGrowsAndShrinksWithinItsLimits(): void {
    const page = new FakeMagnifyPage();
    const twice = -100 * Math.log(2);

    page.pinch(1000, twice);
    page.pinch(1010, twice * 5);
    page.pinch(1020, -twice);
    page.pinch(1030, -twice * 5);
    page.pinch(1040, -twice);

    Assert.areEqual("2 30 120|4 45 130|2 30 120|1 0 100", WebViewMagnifyTests.placesOf(page));
  }

  @TestMethod
  public takesHoldAnewOfAMagnifiedPageOnceTheFingersRested(): void {
    const page = new FakeMagnifyPage();
    const twice = -100 * Math.log(2);
    page.pinch(1000, twice);
    Object.assign(page.view, { scale: 2, offsetLeft: 30, offsetTop: 20 });

    page.pinch(1201, twice);

    Assert.areEqual("2 30 120|4 45 130", WebViewMagnifyTests.placesOf(page));
  }

  @TestMethod
  public leavesOtherTurnsAndThoseAPageTakesToThePage(): void {
    const page = new FakeMagnifyPage();

    page.pinch(1000, -10, { isTrusted: false });
    page.pinch(1010, -10, { ctrlKey: false });
    page.pinch(1020, -10, { defaultPrevented: true });

    Assert.areEqual(0, page.told.length);
    Assert.isFalse(new FakeMagnifyPage(true).isHeard);
  }

  @TestMethod
  @TestData("ltr", "horizontal-tb", "start", "start")
  @TestData("rtl", "horizontal-tb", "start", "end")
  @TestData("ltr", "vertical-rl", "end", "start")
  public putsThePlaceAtTheViewsCornerWithoutAChangeThePageSees(direction: string, writingMode: string, block: string, inline: string): void {
    const page = new FakeMagnifyPage();
    Object.assign(page.style, { direction, writingMode });

    page.place(30, 120);
    new FakeMagnifyPage(false, false).place(1, 2);

    Assert.areEqual([
      "hold {\"scrollMargin\":\"-110px 0px 0px -25px\",\"scrollPadding\":\"0px\",\"scrollSnapType\":\"none\"} 2", "pause",
      `scroll {"block":"${block}","inline":"${inline}","behavior":"instant"}`, "cancel"
    ].join("|"), page.steps.join("|"));
  }

  private receive(method: string, params: object, session: string = String.empty): boolean {
    return this.magnify.receive(this.guest, method, params, session);
  }

  private static report(scale: number): object {
    return { name: "noldovaNoteMagnify", executionContextId: 7, payload: JSON.stringify({ scale, x: 30, y: 20 }) };
  }

  private static placesOf(page: FakeMagnifyPage): string {
    return page.told.map(t => {
      const place = JsonReader.parse(t);
      return ["scale", "x", "y"].map(name => Math.round(place.readNumber(name) * 1000) / 1000).join(" ");
    }).join("|");
  }
}
