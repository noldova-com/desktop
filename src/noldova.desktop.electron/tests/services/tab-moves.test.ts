/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mock } from "node:test";

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewAction, WebViewCommand } from "@noldova/desktop.protocol";

import type { ICarriedPane } from "../../src/interfaces/i-carried-pane.js";
import type { ILayoutHandover } from "../../src/interfaces/i-layout-handover.js";
import { LayoutKeeper } from "../../src/services/layout-keeper.js";
import { MovingViews } from "../../src/services/moving-views.js";
import { WebViewHost } from "../../src/services/web-view-host.js";
import { WebViewSessionStore } from "../../src/services/web-view-session-store.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { FakeDeviceIdentity } from "../fixtures/fake-device-identity.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import type { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";
import { FakeRuntimeConnection } from "../fixtures/fake-runtime-connection.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { PreloadArgumentFixture } from "../fixtures/preload-argument.fixture.js";

class MovesHarness {
  public static readonly REST: JsonObject = { version: 3, middle: { tabs: ["5"] } };

  public readonly connection: FakeRuntimeConnection = new FakeRuntimeConnection();
  public readonly process: FakeMainProcessEnvironment = new FakeMainProcessEnvironment("linux");
  public readonly electron: FakeElectron = new FakeElectron();

  public get source(): FakeMainProcessWindow {
    return MainProcessStartFixture.firstWindow(this.electron);
  }

  public get target(): FakeMainProcessWindow {
    const target = this.electron.windows[1];
    Assert.isDefined(target);
    return target;
  }

  public async startAsync(isManyWindows: boolean = true): Promise<this> {
    await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(this.connection), this.electron, new FakeDeviceIdentity(), this.process, undefined, undefined, null, isManyWindows);
    this.source.bounds = { x: 0, y: 0, width: 800, height: 600 };
    await MainProcessStartFixture.showAsync(this.electron, "linux", this.source);
    return this;
  }

  public async startTwoAsync(): Promise<this> {
    await this.startAsync();
    await this.invokeAsync(this.source, "windowAction", "NewWindow");
    await Condition.waitAsync(() => this.electron.windows.length === 2);
    this.target.bounds = { x: 1000, y: 100, width: 800, height: 600 };
    await MainProcessStartFixture.showAsync(this.electron, "linux", this.target);
    return this;
  }

  public async openThirdAsync(): Promise<FakeMainProcessWindow> {
    await this.invokeAsync(this.source, "windowAction", "NewWindow");
    await Condition.waitAsync(() => this.electron.windows.length === 3);
    const third = this.electron.windows[2];
    Assert.isDefined(third);
    await MainProcessStartFixture.showAsync(this.electron, "linux", third);
    return third;
  }

  public async invokeAsync(window: FakeMainProcessWindow, channel: string, ...values: unknown[]): Promise<unknown> {
    return await this.electron.ipcMain.invoke(`desktop:${channel}`, MainProcessStartFixture.trustedEvent("linux", window.webContents.id), ...values);
  }

  public async invokeByIdAsync(id: number, channel: string, ...values: unknown[]): Promise<unknown> {
    return await this.electron.ipcMain.invoke(`desktop:${channel}`, MainProcessStartFixture.trustedEvent("linux", id), ...values);
  }

  public async answerAsync(isTaken: boolean): Promise<JsonObject> {
    await Condition.waitAsync(() => MovesHarness.sent(this.target, "tabsArrived").length > 0);
    const arrival = JsonReader.fromValue(MovesHarness.sent(this.target, "tabsArrived").at(-1));
    const id = arrival.readString("id");
    Assert.isFalse(await this.invokeAsync(this.source, "tabsArrivedAnswer", id, MovesHarness.layoutOf(isTaken)) === true);
    Assert.isFalse(await this.invokeAsync(this.source, "tabsArrivedClaim", id) === true);
    Assert.isTrue(await this.invokeAsync(this.target, "tabsArrivedClaim", id) === true);
    Assert.areEqual(isTaken, await this.invokeAsync(this.target, "tabsArrivedAnswer", id, MovesHarness.layoutOf(isTaken)));
    return JsonReader.fromValue(Object.fromEntries(Object.entries(arrival.toJson()).filter(([name]) => name !== "id"))).toJson();
  }

  public async arrivalIdAsync(): Promise<string> {
    await Condition.waitAsync(() => MovesHarness.sent(this.target, "tabsArrived").length > 0);
    return JsonReader.fromValue(MovesHarness.sent(this.target, "tabsArrived").at(-1)).readString("id");
  }

  public static keyOf(window: FakeMainProcessWindow): string {
    return PreloadArgumentFixture.read(window.options.webPreferences?.additionalArguments).readString("windowKey");
  }

  public static layoutOf(isTaken: boolean): JsonObject | null {
    return isTaken ? { version: 3, middle: { tabs: ["4"] } } : null;
  }

  public keptLayout(window: FakeMainProcessWindow): JsonObject | null {
    return this.connection.states.get(`writeWindowLayout:${FakeDeviceIdentity.ID}:${MovesHarness.keyOf(window)}`) ?? null;
  }

  public static sent(window: FakeMainProcessWindow, channel: string): unknown[] {
    return window.webContents.sent.filter(t => t[0] === `desktop:${channel}`).map(t => t[1]);
  }

  public static move(x: number, y: number, values: JsonObject = {}): JsonObject {
    return { id: "move-1", x, y, tabs: [{ name: "browser.page", instance: "4", losses: [] }], set: null, isNewWindow: false, window: null, layout: { version: 3 }, rest: MovesHarness.REST, ...values };
  }
}

class HistoryClearFixture {
  private readonly action: WebViewAction;
  public host: WebViewHost | null = null;
  public isDone: boolean = false;

  public constructor(action: WebViewAction) {
    this.action = action;
  }

  public hold(): { readonly restore: () => void } {
    const views = new MovingViews([], () => []);
    const note = (host: WebViewHost): void => {
      this.host = host;
    };
    return mock.method(WebViewHost.prototype, "holdForMove", function (this: WebViewHost): MovingViews {
      note(this);
      return views;
    }).mock;
  }

  public async runAsync(): Promise<void> {
    await this.host?.commandAsync(new WebViewCommand(1, "browser", this.action, null, "workspace-1"));
    this.isDone = true;
  }
}

class MoveChangeFixture {
  private readonly way: string;
  private readonly source: FakeMainProcessWindow;
  private readonly target: FakeMainProcessWindow;
  public isViewChanged: boolean = false;

  public constructor(way: string, source: FakeMainProcessWindow, target: FakeMainProcessWindow) {
    this.way = way;
    this.source = source;
    this.target = target;
  }

  public make(clears: HistoryClearFixture): void {
    const window = this.way.startsWith("the first") ? this.source : this.target;
    if (this.way.endsWith("page loads again"))
      window.webContents.startLoading();
    else if (this.way.endsWith("page crashes"))
      window.webContents.goAway("crashed", 5);
    else if (this.way.endsWith("window closes"))
      window.destroy();
    else if (this.way === "a web view changes")
      this.isViewChanged = true;
    else if (this.way === "kept history is removed")
      void clears.runAsync();
  }
}

@TestClass
export class TabMovesTests {
  @TestMethod
  public async tellsEachWindowWhichOthersAreOpenAndWhenTheirTitlesChangeOrOneCloses(): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const { source, target } = harness;
    const [first, second] = [MovesHarness.keyOf(source), MovesHarness.keyOf(target)];

    target.setPageTitle("Trains");
    await Condition.waitAsync(() => JSON.stringify(MovesHarness.sent(source, "otherWindows").at(-1)) === JSON.stringify([{ key: second, title: "Trains" }]));
    const read = [await harness.invokeAsync(source, "readOtherWindows"), await harness.invokeAsync(target, "readOtherWindows")];
    target.destroy();

    Assert.areEqual(JSON.stringify([[{ key: second, title: "Trains" }], [{ key: first, title: source.title }]]), JSON.stringify(read));
    Assert.areEqual("[]", JSON.stringify(MovesHarness.sent(source, "otherWindows").at(-1)));
  }

  @TestMethod
  public async tellsTheWindowUnderThePointerWhereTheTabsAreAndThatTheyLeftIt(): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const { source, target } = harness;
    const answers: unknown[] = [];
    const dragAsync = async (point: unknown): Promise<void> => void answers.push(await harness.invokeAsync(source, "dragTabs", point));

    await dragAsync({ x: 1100, y: 130, isSet: true });
    await dragAsync({ x: 1200, y: 140, isSet: true });
    await dragAsync({ x: 900, y: 140, isSet: true });
    await dragAsync({ x: 1100, y: 130, isSet: true });
    await dragAsync({ x: 200, y: 140, isSet: true });
    await dragAsync({ x: 1100, y: 130, isSet: true });
    await dragAsync(null);

    Assert.areEqual("true,true,false,true,false,true,false", answers.join(","));
    Assert.areEqual(JSON.stringify([{ x: 100, y: 30, isSet: true }, { x: 200, y: 40, isSet: true }, null, { x: 100, y: 30, isSet: true }, null, { x: 100, y: 30, isSet: true }, null]), JSON.stringify(MovesHarness.sent(target, "tabsOver")));
    Assert.areEqual(0, MovesHarness.sent(source, "tabsOver").length);
  }

  @TestMethod
  @TestData("minimized")
  @TestData("hidden")
  @TestData("covered by its own window")
  @TestData("under Wayland")
  public async findsNoWindowThatThePersonCannotDropOn(way: string): Promise<void> {
    const harness = new MovesHarness();
    if (way === "under Wayland")
      harness.electron.app.switches.set("ozone-platform", "wayland");
    const { source, target } = await harness.startTwoAsync();
    if (way === "minimized")
      target.isMinimizedNow = true;
    else if (way === "hidden")
      target.isShown = false;
    else if (way === "covered by its own window") {
      source.bounds = { x: 900, y: 0, width: 800, height: 600 };
      source.gainFocus();
    }

    const isOver = await harness.invokeAsync(source, "dragTabs", { x: 1100, y: 130, isSet: false });

    Assert.areEqual(false, isOver);
    Assert.areEqual(0, MovesHarness.sent(target, "tabsOver").length);
  }

  @TestMethod
  public async handsTheTabsToTheWindowUnderThePointerAndBringsItForwardOnceItTookThem(): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const { source, target } = harness;
    const set = { id: "s1", name: "Trip", color: "Blue" };

    const moving = harness.invokeAsync(source, "moveTabs", MovesHarness.move(1100, 130, { set }));
    const arrival = await harness.answerAsync(true);
    const isMoved = await moving;
    const isLate = await harness.invokeAsync(target, "tabsArrivedAnswer", "gone", MovesHarness.layoutOf(true));

    Assert.areEqual("true,false", [isMoved, isLate].join(","));
    Assert.areEqual(JSON.stringify({ tabs: [{ name: "browser.page", instance: "4", losses: [] }], set, point: { x: 100, y: 30 } }), JSON.stringify(arrival));
    Assert.isTrue(target.calls.includes("focus"));
    Assert.areEqual(2, harness.electron.windows.length);
  }

  @TestMethod
  public async handsTheTabsToTheWindowThePersonChoseButToNoneThatIsGoneOrTheirOwn(): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const { source, target } = harness;

    const moving = harness.invokeAsync(source, "moveTabs", MovesHarness.move(0, 0, { window: MovesHarness.keyOf(target) }));
    const arrival = await harness.answerAsync(true);
    const answers = [await moving];
    for (const window of [MovesHarness.keyOf(source), "window-gone"])
      answers.push(await harness.invokeAsync(source, "moveTabs", MovesHarness.move(1100, 130, { window })));

    Assert.areEqual("true,false,false", answers.join(","));
    Assert.areEqual("null", JSON.stringify(arrival["point"]));
    Assert.areEqual(1, MovesHarness.sent(target, "tabsArrived").length);
  }

  @TestMethod
  @TestData(1100, true, true)
  @TestData(1100, false, false)
  @TestData(900, true, true)
  public async dropsTheFirstWindowsSessionsOfTheTabsOnlyOnceTheOtherWindowHasThem(x: number, isTaken: boolean, isLeft: boolean): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const dropped: string[] = [];
    const releasing = mock.method(MovingViews.prototype, "release");
    const dropping = mock.method(WebViewSessionStore.prototype, "dropPanesAsync", (window: string) => {
      dropped.push(window);
      return Promise.resolve(true);
    });
    try {
      const moving = harness.invokeAsync(harness.source, "moveTabs", MovesHarness.move(x, 130, { isNewWindow: x === 900 }));
      if (x === 1100)
        await harness.answerAsync(isTaken);
      await moving;

      Assert.areEqual(isLeft ? 1 : 0, releasing.mock.callCount());
      Assert.areEqual(MovesHarness.keyOf(isLeft ? harness.source : harness.target), dropped.join());
    }
    finally {
      dropping.mock.restore();
      releasing.mock.restore();
    }
  }

  @TestMethod
  @TestData("the first page loads again", "while the pages are saved", false)
  @TestData("the first page loads again", "after the copy", false)
  @TestData("the first page loads again", "before the write is sent", false)
  @TestData("the first page loads again", "during the write", true)
  @TestData("the first page crashes", "while the pages are saved", false)
  @TestData("the first page crashes", "after the copy", false)
  @TestData("the first page crashes", "before the write is sent", false)
  @TestData("the first page crashes", "during the write", true)
  @TestData("the first window closes", "while the pages are saved", false)
  @TestData("the first window closes", "after the copy", true)
  @TestData("the first window closes", "before the write is sent", true)
  @TestData("the first window closes", "during the write", true)
  @TestData("the other page loads again", "while the pages are saved", false)
  @TestData("the other page loads again", "after the copy", false)
  @TestData("the other page loads again", "before the write is sent", false)
  @TestData("the other page loads again", "during the write", true)
  @TestData("the other page crashes", "while the pages are saved", false)
  @TestData("the other page crashes", "after the copy", false)
  @TestData("the other page crashes", "before the write is sent", false)
  @TestData("the other page crashes", "during the write", true)
  @TestData("the other window closes", "while the pages are saved", false)
  @TestData("the other window closes", "after the copy", false)
  @TestData("the other window closes", "before the write is sent", false)
  @TestData("the other window closes", "during the write", true)
  @TestData("a web view changes", "while the pages are saved", false)
  @TestData("a web view changes", "after the copy", false)
  @TestData("a web view changes", "before the write is sent", false)
  @TestData("a web view changes", "during the write", true)
  @TestData("kept history is removed", "while the pages are saved", false)
  @TestData("kept history is removed", "after the copy", false)
  @TestData("kept history is removed", "before the write is sent", true)
  @TestData("kept history is removed", "during the write", true)
  public async movesTheTabsOnlyWhenNothingChangedBetweenTheFirstLookAndTheWrite(way: string, time: string, isTaken: boolean): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const { source, target } = harness;
    const change = new MoveChangeFixture(way, source, target);
    const clears = new HistoryClearFixture(WebViewAction.RemoveKeptEntries);
    const holding = clears.hold();
    const written = Promise.withResolvers<boolean>();
    const saving = mock.method(MovingViews.prototype, "saveAsync", () => {
      if (time === "while the pages are saved")
        change.make(clears);
      return Promise.resolve(true);
    });
    const looking = mock.getter(MovingViews.prototype, "isUnchanged", () => !change.isViewChanged);
    const releasing = mock.method(MovingViews.prototype, "release");
    const seeding = mock.method(LayoutKeeper.prototype, "handOverAsync", async (handover: ILayoutHandover) => await written.promise && (time !== "before the write is sent" || handover.canStillMove()));
    const dropping = mock.method(WebViewSessionStore.prototype, "dropCopiesAsync", () => Promise.resolve(true));
    try {
      const moving = harness.invokeAsync(source, "moveTabs", MovesHarness.move(1100, 130));
      const id = await harness.arrivalIdAsync();
      const targetId = target.webContents.id;
      await harness.invokeByIdAsync(targetId, "tabsArrivedClaim", id);
      if (time === "after the copy")
        change.make(clears);
      const answering = harness.invokeByIdAsync(targetId, "tabsArrivedAnswer", id, MovesHarness.layoutOf(true));
      if (time === "during the write" || time === "before the write is sent") {
        await Condition.waitAsync(() => seeding.mock.callCount() === 1);
        change.make(clears);
      }
      written.resolve(true);
      await answering;
      const isMoved = await moving;

      Assert.areEqual(isTaken, isMoved);
      Assert.areEqual(isTaken ? 1 : 0, releasing.mock.callCount());
      Assert.isTrue(!isTaken || dropping.mock.callCount() === 0);
    }
    finally {
      for (const mocked of [dropping, seeding, releasing, looking, saving])
        mocked.mock.restore();
      holding.restore();
    }
  }

  @TestMethod
  @TestData("the first page loads again", false)
  @TestData("the first page crashes", false)
  @TestData("the first window closes", false)
  @TestData("a web view changes", false)
  @TestData("kept history is removed", false)
  @TestData("nothing", true)
  public async opensANewWindowForTheTabsOnlyWhenNothingChangedWhileTheyWereSaved(way: string, isTaken: boolean): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const { source, target } = harness;
    const change = new MoveChangeFixture(way, source, target);
    const clears = new HistoryClearFixture(WebViewAction.RemoveKeptEntries);
    const holding = clears.hold();
    const saving = mock.method(MovingViews.prototype, "saveAsync", () => {
      change.make(clears);
      return Promise.resolve(true);
    });
    const looking = mock.getter(MovingViews.prototype, "isUnchanged", () => !change.isViewChanged);
    const releasing = mock.method(MovingViews.prototype, "release");
    try {
      const isMoved = await harness.invokeAsync(source, "moveTabs", MovesHarness.move(900, 130, { isNewWindow: true }));
      if (isTaken)
        await Condition.waitAsync(() => JSON.stringify(harness.keptLayout(source)) === JSON.stringify(MovesHarness.REST));

      Assert.areEqual(isTaken, isMoved);
      Assert.areEqual(isTaken ? "3,1" : "2,0", [harness.electron.windows.length, releasing.mock.callCount()].join(","));
      Assert.areEqual(isTaken, JSON.stringify(harness.keptLayout(source)) === JSON.stringify(MovesHarness.REST));
    }
    finally {
      for (const mocked of [releasing, looking, saving])
        mocked.mock.restore();
      holding.restore();
    }
  }

  @TestMethod
  @TestData("first", true, false)
  @TestData("first", false, false)
  @TestData("other", true, false)
  @TestData("other", false, false)
  @TestData("first", true, true)
  @TestData("first", false, true)
  @TestData("other", true, true)
  @TestData("other", false, true)
  public async keepsWhatAWindowSaysOnItsWayOutWhileTheMoveIsWrittenAsTheMoveThenEnds(role: string, isTaken: boolean, isOtherRefused: boolean): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const window = role === "first" ? harness.source : harness.target;
    const third = isOtherRefused ? await harness.openThirdAsync() : null;
    const written = Promise.withResolvers<boolean>();
    const seeding = mock.method(LayoutKeeper.prototype, "handOverAsync", () => written.promise);
    const dropped: string[] = [];
    const dropping = mock.method(WebViewSessionStore.prototype, "dropPanesAsync", (from: string) => {
      dropped.push(from);
      return Promise.resolve(true);
    });
    try {
      const moving = harness.invokeAsync(harness.source, "moveTabs", MovesHarness.move(1100, 130));
      const id = await harness.arrivalIdAsync();
      await harness.invokeAsync(harness.target, "tabsArrivedClaim", id);
      const answering = harness.invokeAsync(harness.target, "tabsArrivedAnswer", id, MovesHarness.layoutOf(true));
      await Condition.waitAsync(() => seeding.mock.callCount() === 1);
      if (!Object.isNull(third)) {
        const offers = MovesHarness.sent(window, "tabsArrived").length;
        const offering = harness.invokeAsync(third, "moveTabs", MovesHarness.move(0, 0, { id: "move-2", window: MovesHarness.keyOf(window) }));
        await Condition.waitAsync(() => MovesHarness.sent(window, "tabsArrived").length === offers + 1);
        await harness.invokeAsync(window, "tabsArrivedAnswer", JsonReader.fromValue(MovesHarness.sent(window, "tabsArrived").at(-1)).readString("id"), null);
        Assert.areEqual(false, await offering);
      }
      const saving = harness.invokeAsync(window, "writeLayout", { version: 3, now: "taken" }, { version: 3, now: "refused" }, role === "first" ? "move-1" : id);
      window.webContents.startLoading();
      const reading = harness.invokeAsync(window, "readLayout");
      written.resolve(isTaken);

      Assert.areEqual(isTaken, await moving);
      await answering;
      Assert.areEqual(JSON.stringify({ payload: null }), JSON.stringify(await saving));
      Assert.areEqual(JSON.stringify({ payload: { version: 3, now: isTaken ? "taken" : "refused" } }), JSON.stringify(await reading));
      Assert.areEqual(MovesHarness.keyOf(isTaken ? harness.source : harness.target), dropped.join(","));
    }
    finally {
      dropping.mock.restore();
      seeding.mock.restore();
    }
  }

  @TestMethod
  @TestData("gone")
  @TestData("never asked about")
  public async countsAMoveThatIsOverBeforeAWindowAnswersAsRefusedInWhatThatWindowSaysOnItsWayOut(move: string): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const moving = harness.invokeAsync(harness.source, "moveTabs", MovesHarness.move(1100, 130));
    await harness.answerAsync(true);
    await moving;

    await harness.invokeAsync(harness.target, "tabsArrivedAnswer", "gone", MovesHarness.layoutOf(true));
    await harness.invokeAsync(harness.target, "writeLayout", { version: 3, now: "taken" }, { version: 3, now: "refused" }, move);

    Assert.areEqual(JSON.stringify({ version: 3, now: "refused" }), JSON.stringify(harness.keptLayout(harness.target)));
  }

  @TestMethod
  public async keepsOnlyTheDecisionAWindowCanStillAskAbout(): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const sayAsync = async (move: string): Promise<string> => {
      await harness.invokeAsync(harness.source, "writeLayout", { version: 3, now: "taken" }, { version: 3, now: "refused" }, move);
      return String(harness.keptLayout(harness.source)?.["now"]);
    };

    await harness.invokeAsync(harness.source, "moveTabs", MovesHarness.move(900, 300, { id: "first", isNewWindow: true }));
    const said = [await sayAsync("first")];
    await harness.invokeAsync(harness.source, "moveTabs", MovesHarness.move(900, 300, { id: "second", isNewWindow: true }));
    said.push(await sayAsync("second"), await sayAsync("first"));

    Assert.areEqual("taken,taken,refused", said.join(","));
  }

  @TestMethod
  public async leavesTheTabsWhereTheyAreWhenTheOtherWindowRefusesThem(): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();

    const moving = harness.invokeAsync(harness.source, "moveTabs", MovesHarness.move(1100, 130));
    await harness.answerAsync(false);

    Assert.areEqual(false, await moving);
    Assert.isFalse(harness.target.calls.includes("focus"));
  }

  @TestMethod
  public async leavesTheTabsWhereTheyAreWhenTheOtherWindowNeverAnswers(): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const moving = harness.invokeAsync(harness.source, "moveTabs", MovesHarness.move(1100, 130));
      await Condition.waitAsync(() => MovesHarness.sent(harness.target, "tabsArrived").length === 1);
      mock.timers.tick(5_000);
      const isMoved = await moving;
      const id = JsonReader.fromValue(MovesHarness.sent(harness.target, "tabsArrived").at(-1)).readString("id");

      Assert.areEqual("false,false,false", [isMoved, await harness.invokeAsync(harness.target, "tabsArrivedClaim", id), await harness.invokeAsync(harness.target, "tabsArrivedAnswer", id, MovesHarness.layoutOf(true))].join(","));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData(4_999, "true,true,true")
  @TestData(5_000, "true,false,false")
  public async givesAWindowThatAskedInTimeAsLongAgainToSayThatItHasTheTabs(time: number, expected: string): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const moving = harness.invokeAsync(harness.source, "moveTabs", MovesHarness.move(1100, 130));
      await Condition.waitAsync(() => MovesHarness.sent(harness.target, "tabsArrived").length === 1);
      const id = JsonReader.fromValue(MovesHarness.sent(harness.target, "tabsArrived").at(-1)).readString("id");
      const isClaimed = await harness.invokeAsync(harness.target, "tabsArrivedClaim", id);
      mock.timers.tick(time);
      const isAnswered = await harness.invokeAsync(harness.target, "tabsArrivedAnswer", id, MovesHarness.layoutOf(true));

      Assert.areEqual(expected, [isClaimed, isAnswered, await moving].join(","));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData("closes")
  @TestData("crashes")
  @TestData("loads again")
  public async leavesTheTabsWhereTheyAreWhenTheOtherWindowAskedInTimeAndThenEnds(way: string): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const { source, target } = harness;
    const moving = harness.invokeAsync(source, "moveTabs", MovesHarness.move(1100, 130));
    await Condition.waitAsync(() => MovesHarness.sent(target, "tabsArrived").length === 1);
    await harness.invokeAsync(target, "tabsArrivedClaim", JsonReader.fromValue(MovesHarness.sent(target, "tabsArrived").at(-1)).readString("id"));

    if (way === "closes")
      target.destroy();
    else if (way === "crashes")
      target.webContents.goAway("crashed", 5);
    else
      target.webContents.startLoading();

    Assert.areEqual(false, await moving);
  }

  @TestMethod
  @TestData("is kept", "true,true", true)
  @TestData("can't be kept", "false,false", false)
  @TestData("fails", "false,false", false)
  @TestData("is no layout", "false,false", false)
  public async decidesByWhetherTheOtherWindowsLayoutWithTheTabsIsKept(way: string, expected: string, isKept: boolean): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const before = harness.keptLayout(harness.target);
    const dropping = mock.method(WebViewSessionStore.prototype, "dropCopiesAsync", () => Promise.resolve(true));
    const seeding = way === "fails" ? mock.method(LayoutKeeper.prototype, "handOverAsync", () => Promise.reject(new Error("The runtime is gone."))) : null;
    try {
      const moving = harness.invokeAsync(harness.source, "moveTabs", MovesHarness.move(1100, 130));
      const id = await harness.arrivalIdAsync();
      await harness.invokeAsync(harness.target, "tabsArrivedClaim", id);
      harness.connection.isFailing = way === "can't be kept";
      const isAnswered = await harness.invokeAsync(harness.target, "tabsArrivedAnswer", id, way === "is no layout" ? "layout" : MovesHarness.layoutOf(true));

      Assert.areEqual(expected, [isAnswered, await moving].join(","));
      Assert.areEqual(JSON.stringify(isKept ? MovesHarness.layoutOf(true) : before), JSON.stringify(harness.keptLayout(harness.target)));
      Assert.areEqual(isKept ? 0 : 1, dropping.mock.callCount());
    }
    finally {
      seeding?.mock.restore();
      dropping.mock.restore();
    }
  }

  @TestMethod
  @TestData("loads again", true, "true,true,true")
  @TestData("crashes", true, "true,true,true")
  @TestData("answers again", true, "true,true,true")
  @TestData("takes long", true, "true,true,true")
  @TestData("loads again", false, "false,false,false")
  @TestData("closes", true, "true,true,true")
  public async letsTheWrittenLayoutDecideWhateverTheOtherWindowDoesWhileItIsWritten(way: string, isKept: boolean, expected: string): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const { source, target } = harness;
    const written = Promise.withResolvers<boolean>();
    const seeding = mock.method(LayoutKeeper.prototype, "handOverAsync", () => written.promise);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const moving = harness.invokeAsync(source, "moveTabs", MovesHarness.move(1100, 130));
      const id = await harness.arrivalIdAsync();
      await harness.invokeAsync(target, "tabsArrivedClaim", id);
      const answers = [harness.invokeAsync(target, "tabsArrivedAnswer", id, MovesHarness.layoutOf(true))];
      await Condition.waitAsync(() => seeding.mock.callCount() === 1);
      if (way === "loads again")
        target.webContents.startLoading();
      else if (way === "crashes")
        target.webContents.goAway("crashed", 5);
      else if (way === "closes")
        target.destroy();
      else if (way === "answers again")
        answers.push(harness.invokeAsync(target, "tabsArrivedAnswer", id, null));
      else
        mock.timers.tick(5_000);
      written.resolve(isKept);

      Assert.areEqual(expected, [await answers[0], await answers.at(-1), await moving].join(","));
    }
    finally {
      mock.timers.reset();
      seeding.mock.restore();
    }
  }

  @TestMethod
  @TestData("during the save", WebViewAction.RemoveKeptEntries, "true,false,false")
  @TestData("during the save", WebViewAction.ClearProfile, "true,false,false")
  @TestData("after the save", WebViewAction.RemoveKeptEntries, "true,false,false")
  @TestData("during the write", WebViewAction.RemoveKeptEntries, "true,true,true")
  @TestData("during the write", WebViewAction.ClearProfile, "true,true,true")
  @TestData("during the write that fails", WebViewAction.RemoveKeptEntries, "true,false,false")
  @TestData("during the write that fails", WebViewAction.ClearProfile, "true,false,false")
  @TestData("never", WebViewAction.RemoveKeptEntries, "true,true,true")
  public async leavesTheTabsWhereTheyAreWhenKeptHistoryIsRemovedBeforeTheMoveIsDecided(time: string, action: WebViewAction, expected: string): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const clears = new HistoryClearFixture(action);
    const written = Promise.withResolvers<boolean>();
    const holding = clears.hold();
    const dropping = mock.method(WebViewSessionStore.prototype, "dropCopiesAsync", () => Promise.resolve(true));
    const saving = mock.method(MovingViews.prototype, "saveAsync", async () => {
      if (time === "during the save")
        await clears.runAsync();
      return true;
    });
    const seeding = mock.method(LayoutKeeper.prototype, "handOverAsync", () => written.promise);
    try {
      const moving = harness.invokeAsync(harness.source, "moveTabs", MovesHarness.move(1100, 130));
      const id = await harness.arrivalIdAsync();
      const isClaimed = await harness.invokeAsync(harness.target, "tabsArrivedClaim", id);
      if (time === "after the save")
        await clears.runAsync();
      const answer = harness.invokeAsync(harness.target, "tabsArrivedAnswer", id, MovesHarness.layoutOf(true));
      const isWritten = time !== "during the write that fails";
      if (time.startsWith("during the write")) {
        await Condition.waitAsync(() => seeding.mock.callCount() === 1);
        const clearing = clears.runAsync();
        await new Promise(resolve => setImmediate(resolve));
        Assert.isFalse(clears.isDone);
        written.resolve(isWritten);
        await clearing;
        Assert.isTrue(clears.isDone);
      }
      written.resolve(true);

      Assert.areEqual(expected, [isClaimed, await answer, await moving].join(","));
      Assert.areEqual(expected === "true,false,false" ? 1 : 0, dropping.mock.callCount());
      Assert.areEqual(expected === "true,false,false" && isWritten ? 1 : 0, MainProcessStartFixture.readErrors(harness.process, "The tabs stayed in their window, since kept history was removed meanwhile").length);
    }
    finally {
      seeding.mock.restore();
      saving.mock.restore();
      dropping.mock.restore();
      holding.restore();
    }
  }

  @TestMethod
  public async leavesTheTabsWhereTheyAreWhenAWindowSaysItTookThemButNeverAsked(): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const moving = harness.invokeAsync(harness.source, "moveTabs", MovesHarness.move(1100, 130));
    await harness.invokeAsync(harness.target, "tabsArrivedAnswer", await harness.arrivalIdAsync(), MovesHarness.layoutOf(true));

    Assert.areEqual(false, await moving);
  }

  @TestMethod
  public async letsAWindowAskForTheTabsOnlyOnce(): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const moving = harness.invokeAsync(harness.source, "moveTabs", MovesHarness.move(1100, 130));
    const id = await harness.arrivalIdAsync();
    const claims = [await harness.invokeAsync(harness.target, "tabsArrivedClaim", id), await harness.invokeAsync(harness.target, "tabsArrivedClaim", id)];
    await harness.invokeAsync(harness.target, "tabsArrivedAnswer", id, MovesHarness.layoutOf(true));

    Assert.areEqual("true,false,true", [...claims, await moving].join(","));
  }

  @TestMethod
  @TestData("a page can't be saved", 0)
  @TestData("saving fails", 1)
  @TestData("the other window has the pane", 0)
  @TestData("this window closes meanwhile", 0)
  public async refusesTheOtherWindowWhenNotEveryTabCanGo(way: string, errors: number): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const { source, target } = harness;
    const asked: string[] = [];
    const views = new MovingViews([], () => []);
    const holding = mock.method(WebViewHost.prototype, "holdForMove", (_: number, panes: readonly ICarriedPane[]) => {
      asked.push(...panes.map(({ pane, accepted }) => [pane.name.text, pane.instance, ...accepted].join(" ")));
      return views;
    });
    const saving = mock.method(MovingViews.prototype, "saveAsync", () => {
      if (way === "this window closes meanwhile")
        source.destroy();
      return way === "saving fails" ? Promise.reject(new Error("The page is gone.")) : Promise.resolve(way !== "a page can't be saved");
    });
    try {
      if (way === "the other window has the pane")
        harness.electron.ipcMain.send("desktop:webViewPanes", MainProcessStartFixture.trustedEvent("linux", target.webContents.id), [{ name: "browser.page", instance: "4" }]);
      const moving = harness.invokeAsync(source, "moveTabs", MovesHarness.move(1100, 130, { tabs: [{ name: "browser.page", instance: "4", losses: ["Sending"] }] }));
      const isClaimed = await harness.invokeAsync(target, "tabsArrivedClaim", await harness.arrivalIdAsync());

      Assert.areEqual("false,false", [isClaimed, await moving].join(","));
      Assert.areEqual("browser.page 4 Sending", asked.join(","));
      Assert.areEqual(errors, MainProcessStartFixture.readErrors(harness.process, "The tabs stayed in their window, since moving them failed: ").length);
    }
    finally {
      saving.mock.restore();
      holding.mock.restore();
    }
  }

  @TestMethod
  @TestData(true, 0)
  @TestData(false, 1)
  public async removesTheCopiesOfTheSessionsWhenTheOtherWindowRefusesAfterAllAndSaysWhenItCannot(isRemoved: boolean, errors: number): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const removing = mock.method(WebViewSessionStore.prototype, "dropCopiesAsync", () => Promise.resolve(isRemoved));
    try {
      const moving = harness.invokeAsync(harness.source, "moveTabs", MovesHarness.move(1100, 130));
      await harness.answerAsync(false);

      Assert.areEqual(false, await moving);
      Assert.areEqual(MovesHarness.keyOf(harness.target), removing.mock.calls.map(t => t.arguments[0]).join(","));
      Assert.areEqual(errors, MainProcessStartFixture.readErrors(harness.process, "The tabs stayed in their window, but copies of their pages' sessions").length);
    }
    finally {
      removing.mock.restore();
    }
  }

  @TestMethod
  public async leavesTheTabsWhereTheyAreWhenTheOtherWindowCannotBeTold(): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const { source, target } = harness;
    const send = target.webContents.send.bind(target.webContents);
    let id = String.empty;
    target.webContents.send = (channel: string, ...values: unknown[]): void => {
      if (channel !== "desktop:tabsArrived") {
        send(channel, ...values);
        return;
      }
      id = JsonReader.fromValue(values[0]).readString("id");
      throw new Error("The page is gone.");
    };

    const isMoved = await harness.invokeAsync(source, "moveTabs", MovesHarness.move(1100, 130));

    Assert.areEqual("false,false", [isMoved, await harness.invokeAsync(target, "tabsArrivedClaim", id)].join(","));
    Assert.areEqual(1, MainProcessStartFixture.readErrors(harness.process, "The tabs stayed in their window, since moving them failed: ").length);
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async countsTheTabsAsMovedOnceTheyAreSavedAlsoWhenTheirPagesCannotLetGo(isNewWindow: boolean): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const releasing = mock.method(MovingViews.prototype, "release", () => {
      throw new Error("The page is gone.");
    });
    try {
      const moving = harness.invokeAsync(harness.source, "moveTabs", MovesHarness.move(1100, 130, { isNewWindow }));
      if (!isNewWindow)
        await harness.answerAsync(true);

      Assert.areEqual(true, await moving);
      Assert.areEqual(JSON.stringify(MovesHarness.REST), JSON.stringify(harness.keptLayout(harness.source)));
      Assert.areEqual(1, MainProcessStartFixture.readErrors(harness.process, "The tabs moved, but their pages in the window they left could not let go of their sessions: ").length);
    }
    finally {
      releasing.mock.restore();
    }
  }

  @TestMethod
  public async countsTheTabsAsMovedAlsoWhenTheirWindowCannotComeToTheFront(): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    harness.target.focus = () => {
      throw new Error("The window is gone.");
    };

    const moving = harness.invokeAsync(harness.source, "moveTabs", MovesHarness.move(1100, 130));
    await harness.answerAsync(true);

    Assert.areEqual(true, await moving);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(harness.process, "The tabs moved, but their window could not come to the front: ").length);
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async forgetsTheNewWindowsLayoutAndSessionsWhenItCannotOpenOrAPageCannotBeSaved(isSaved: boolean): Promise<void> {
    const harness = await new MovesHarness().startAsync();
    const saving = mock.method(MovingViews.prototype, "saveAsync", () => Promise.resolve(isSaved));
    const removing = mock.method(WebViewSessionStore.prototype, "dropCopiesAsync");
    try {
      const kept = [...harness.connection.states.keys()].join();
      harness.electron.screen.getAllDisplays = () => {
        throw new Error("No screen.");
      };

      const isMoved = await harness.invokeAsync(harness.source, "moveTabs", MovesHarness.move(900, 300));

      Assert.areEqual(false, isMoved);
      Assert.areEqual(1, harness.electron.windows.length);
      Assert.areEqual(kept, [...harness.connection.states.keys()].join());
      Assert.areEqual(isSaved ? 1 : 0, removing.mock.callCount());
    }
    finally {
      removing.mock.restore();
      saving.mock.restore();
    }
  }

  @TestMethod
  @TestData(900, 300, false, "780 280 800 600")
  @TestData(1100, 130, true, "980 110 800 600")
  @TestData(1900, 1030, true, "1120 440 800 600")
  @TestData(30, 5, true, "0 0 800 600")
  @TestData(5000, 300, true, "1120 280 800 600")
  public async opensANewWindowWithTheTabsUnderThePointerWhereNoWindowTakesThemOrThePersonAsksForOne(x: number, y: number, isNewWindow: boolean, expected: string): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();

    const isMoved = await harness.invokeAsync(harness.source, "moveTabs", MovesHarness.move(x, y, { isNewWindow }));
    await Condition.waitAsync(() => harness.electron.windows.length === 3);
    const opened = harness.electron.windows[2];
    Assert.isDefined(opened);
    await MainProcessStartFixture.showAsync(harness.electron, "linux", opened);

    Assert.areEqual(true, isMoved);
    Assert.areEqual(expected, [opened.bounds.x, opened.bounds.y, opened.bounds.width, opened.bounds.height].join(" "));
    Assert.areEqual(JSON.stringify({ version: 3 }), JSON.stringify(harness.keptLayout(opened)));
    Assert.areEqual(0, MovesHarness.sent(harness.target, "tabsArrived").length);
  }

  @TestMethod
  public async closesTheNewWindowAgainWhenTheLayoutsCannotBeKept(): Promise<void> {
    const harness = await new MovesHarness().startAsync();
    harness.connection.isFailing = true;

    const isMoved = await harness.invokeAsync(harness.source, "moveTabs", MovesHarness.move(900, 300));

    Assert.areEqual(false, isMoved);
    Assert.areEqual("false,true", harness.electron.windows.map(t => t.isDestroyed()).join(","));
    Assert.areEqual("null", JSON.stringify(harness.keptLayout(harness.target)));
  }

  @TestMethod
  public async opensNoWindowForTheTabsAndForgetsTheirLayoutInAnAppOfOneWindow(): Promise<void> {
    const harness = await new MovesHarness().startAsync(false);
    const kept = [...harness.connection.states.keys()].join();

    const isMoved = await harness.invokeAsync(harness.source, "moveTabs", MovesHarness.move(900, 300));

    Assert.areEqual(false, isMoved);
    Assert.areEqual(1, harness.electron.windows.length);
    Assert.areEqual(kept, [...harness.connection.states.keys()].join());
  }

  @TestMethod
  @TestData({ x: 1 })
  @TestData("move")
  public async saysWhyTabsStayWhenTheirMoveCannotBeRead(move: unknown): Promise<void> {
    const harness = await new MovesHarness().startAsync();

    const isMoved = await harness.invokeAsync(harness.source, "moveTabs", move);

    Assert.areEqual(false, isMoved);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(harness.process, "The tabs stayed in their window, since moving them failed: ").length);
  }

  @TestMethod
  public async movesTheWindowUnderThePointerUnlessItFillsTheScreenOrThePlaceIsNoNumber(): Promise<void> {
    const harness = await new MovesHarness().startAsync();
    const { source } = harness;
    const answers = [await harness.invokeAsync(source, "moveWindow", 40, 50)];
    source.isMaximizedNow = true;
    answers.push(await harness.invokeAsync(source, "moveWindow", 60, 70));
    const place = `${source.bounds.x} ${source.bounds.y} ${source.bounds.width} ${source.bounds.height}`;
    answers.push(await harness.invokeAsync(source, "moveWindow", 0.5, 70), await harness.invokeAsync(source, "moveWindow", 60, "70"));
    source.isFullScreenNow = true;
    answers.push(await harness.invokeAsync(source, "moveWindow", 80, 90));

    Assert.areEqual("true,true,false,false,false", answers.join(","));
    Assert.areEqual("60 70 800 600", place);
    Assert.areEqual("60 70", `${source.bounds.x} ${source.bounds.y}`);
    Assert.areEqual(1, source.calls.filter(t => t === "unmaximize").length);
  }

  @TestMethod
  public async doesNothingForAPageThatIsNotItsOwn(): Promise<void> {
    const harness = await new MovesHarness().startTwoAsync();
    const askAsync = async (channel: string, ...values: unknown[]): Promise<unknown> => await harness.electron.ipcMain.invoke(`desktop:${channel}`, { sender: { id: 1 }, senderFrame: null }, ...values);

    const answers = [await askAsync("readOtherWindows"), await askAsync("dragTabs", { x: 1100, y: 130, isSet: false }), await askAsync("moveTabs", MovesHarness.move(1100, 130)), await askAsync("moveWindow", 1, 2), await askAsync("tabsArrivedClaim", "1"), await askAsync("tabsArrivedAnswer", "1", true)];

    Assert.areEqual("[[],false,false,false,false,false]", JSON.stringify(answers));
    Assert.areEqual(0, MovesHarness.sent(harness.target, "tabsOver").length + MovesHarness.sent(harness.target, "tabsArrived").length);
  }
}
