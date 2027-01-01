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

import { WebViewVideoNote } from "../../src/enums/web-view-video-note.js";
import { WebViewSmallVideo } from "../../src/services/web-view-small-video.js";
import { WebViewSmallWindow } from "../../src/services/web-view-small-window.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { FakePrintDocument } from "../fixtures/fake-print-document.fixture.js";
import { FakeVideo } from "../fixtures/fake-video.fixture.js";
import { FakeVideoHolder } from "../fixtures/fake-video-holder.fixture.js";
import { FakeVideoPage } from "../fixtures/fake-video-page.fixture.js";
import { FakeVideoRoot } from "../fixtures/fake-video-root.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewSmallVideoTests {
  private readonly clock: FakeClock = new FakeClock();
  private readonly guest: FakeWebViewContents = new FakeWebViewContents(5);
  private readonly window: WebViewSmallWindow = new WebViewSmallWindow(() => this.clock.now());
  private readonly told: string[] = [];
  private readonly otherTold: string[] = [];
  private readonly logs: string[] = [];
  private readonly worlds: Map<string, number> = new Map();
  private isAgents: boolean = false;
  private contexts: number = 0;
  private readonly video: WebViewSmallVideo = this.create("1", this.told);
  private readonly other: WebViewSmallVideo = this.create("2", this.otherTold);

  @TestMethod
  public async hearsOnlyItsOwnWorldInThePageAndInAFrame(): Promise<void> {
    await WebViewSmallVideo.hearAsync(this.guest);
    await WebViewSmallVideo.hearAsync(this.guest, "frame-1");

    Assert.areEqual(Array.from({ length: 2 }, () => JSON.stringify({ name: "noldovaNoteVideo", executionContextName: "noldova.prints" })).join("|"),
      this.guest.debugger.sent.map(t => JSON.stringify(t.params)).join("|"));
    Assert.areEqual("frame-1 Runtime.addBinding", this.guest.debugger.framed.join(","));
  }

  @TestMethod
  @TestData("Runtime.bindingCalled", "noldovaNoteVideo", true)
  @TestData("Runtime.bindingCalled", "noldovaNoteHistory", false)
  @TestData("Page.loadEventFired", "noldovaNoteVideo", false)
  public takesOnlyItsOwnCalls(method: string, name: string, isTaken: boolean): void {
    Assert.areEqual(isTaken, this.video.receive(this.guest, method, { name, payload: WebViewVideoNote.Entered, executionContextId: 1 }, String.empty));
    Assert.areEqual(isTaken ? "true false" : String.empty, this.told.join("|"));
  }

  @TestMethod
  @TestData(WebViewVideoNote.PlaysOn, "false true", "false false")
  @TestData(WebViewVideoNote.Unknown, "false true", "false true")
  @TestData(WebViewVideoNote.Stays, "false false", "false false")
  public async asksForThePageUnlessThePauseCloseMakesFollowsAtOnce(note: WebViewVideoNote, alone: string, withPause: string): Promise<void> {
    this.note(note);
    this.note(WebViewVideoNote.Entered);
    this.note(note);
    this.note(note);
    await this.passAsync(149);
    const early = this.told.join("|");
    await this.passAsync(1);
    this.note(WebViewVideoNote.Paused);
    this.note(WebViewVideoNote.Entered);
    this.note(note);
    this.note(WebViewVideoNote.Paused, 2);
    this.note(WebViewVideoNote.Paused);
    await this.passAsync(150);

    Assert.areEqual(note === WebViewVideoNote.Stays ? "true false|false false" : "true false", early);
    Assert.areEqual(`true false|${alone}|true false|${withPause}`, this.told.join("|"));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public async saysThatAVideoIsOutUntilItIsSettledThatItLeft(): Promise<void> {
    const states = [this.video.isOut];
    this.note(WebViewVideoNote.Entered);
    states.push(this.video.isOut);
    this.note(WebViewVideoNote.PlaysOn);
    states.push(this.video.isOut);
    await this.passAsync(150);
    states.push(this.video.isOut);
    this.note(WebViewVideoNote.Entered);
    this.video.reset();

    Assert.areEqual("false,true,true,false,false", [...states, this.video.isOut].join(","));
  }

  @TestMethod
  public asksNoPageBackWhenTheNextVideoFollows(): void {
    this.note(WebViewVideoNote.Entered);
    this.note(WebViewVideoNote.PlaysOn);
    this.note(WebViewVideoNote.Entered);
    this.note(WebViewVideoNote.Entered, 2, "frame-1");
    this.note(WebViewVideoNote.PlaysOn);

    Assert.areEqual("true false|false false|true false", this.told.join("|"));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public async asksForThePageAlsoWhenItOnlyAsksForTheWindowAgainMeanwhile(): Promise<void> {
    this.note(WebViewVideoNote.Entered);
    this.note(WebViewVideoNote.PlaysOn);
    this.note(WebViewVideoNote.Asked);
    await this.passAsync(150);

    Assert.areEqual("true false|false true", this.told.join("|"));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  @TestData("Entered", 0, "false false")
  @TestData("Asked", 0, "false false")
  @TestData("Asked", 999, "false false")
  @TestData("Asked", 1000, "false true")
  public async asksNoPageBackWhenAnotherViewsVideoTakesTheWindowBeforeOrAfterItsOwnLeaves(note: string, passed: number, expected: string): Promise<void> {
    this.note(WebViewVideoNote.Entered);
    this.note(WebViewVideoNote.PlaysOn);
    this.noteIn(this.other, note);
    const after = this.told.join("|");
    this.note(WebViewVideoNote.Entered);
    this.noteIn(this.other, note);
    await this.passAsync(passed);
    this.note(WebViewVideoNote.PlaysOn);
    await this.passAsync(150);

    Assert.areEqual("true false|false false", after);
    Assert.areEqual(`${after}|true false|${expected}`, this.told.join("|"));
    Assert.areEqual(note === "Entered" ? "true false" : String.empty, this.otherTold.join("|"));
  }

  @TestMethod
  public async asksForNoPageRightAfterAnAgentsInput(): Promise<void> {
    this.note(WebViewVideoNote.Entered);
    this.isAgents = true;
    this.note(WebViewVideoNote.PlaysOn);
    this.isAgents = false;
    this.note(WebViewVideoNote.Entered);
    this.note(WebViewVideoNote.PlaysOn);
    await this.passAsync(150);

    Assert.areEqual("true false|false false|true false|false true", this.told.join("|"));
  }

  @TestMethod
  @TestData("main", "Page.frameNavigated", "main")
  @TestData("child", "Page.frameNavigated", "child")
  @TestData("far", "Page.frameNavigated", "far")
  @TestData("child", "Page.frameNavigated", "main")
  @TestData("child", "Page.frameDetached", "child")
  @TestData("far", "Target.detachedFromTarget", "far")
  public async saysAtOnceThatAVideoLeftWithItsDocument(holder: string, method: string, gone: string): Promise<void> {
    const change = (): void => {
      if (method === "Page.frameNavigated")
        this.showFrame(gone);
      else
        this.video.receive(this.guest, method, { frameId: gone, sessionId: "a" }, String.empty);
    };
    await this.showFramesAsync();
    this.noteFrom(holder, WebViewVideoNote.Entered);
    change();
    const held = this.told.join("|");
    await this.showFramesAsync();
    this.noteFrom(holder, WebViewVideoNote.Entered);
    this.noteFrom(holder, WebViewVideoNote.PlaysOn);
    change();
    await this.passAsync(150);

    Assert.areEqual("true false|false false", held);
    Assert.areEqual("true false|false false|true false|false false", this.told.join("|"));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public async keepsAVideoWhenAnotherFrameShowsAnotherPageOrGoes(): Promise<void> {
    await this.showFramesAsync();
    this.note(WebViewVideoNote.Entered, 2);
    this.showFrame("far");
    this.showFrame("late");
    this.video.receive(this.guest, "Page.frameDetached", { frameId: "late" }, String.empty);
    this.video.receive(this.guest, "Target.detachedFromTarget", { sessionId: "a" }, String.empty);
    this.video.receive(this.guest, "Page.frameNavigated", {}, String.empty);
    this.video.receive(this.guest, "Page.documentOpened", {}, String.empty);

    Assert.areEqual("true false", this.told.join("|"));
  }

  @TestMethod
  public saysThatAVideoOfAPageItNeverSawOpenLeftWithTheNextPageOrTheView(): void {
    this.note(WebViewVideoNote.Entered, 40);
    this.showFrame("main");
    this.note(WebViewVideoNote.Entered, 41);
    this.video.reset();
    this.note(WebViewVideoNote.Entered, 42);
    this.note(WebViewVideoNote.PlaysOn, 42);
    this.video.reset();
    this.video.reset();

    Assert.areEqual("true false|false false|true false|false false|true false|false false", this.told.join("|"));
  }

  @TestMethod
  public async watchesAPageAgainThatWritesItselfAnew(): Promise<void> {
    await this.showFramesAsync();
    this.guest.debugger.sent.length = 0;
    this.guest.debugger.framed.length = 0;
    this.note(WebViewVideoNote.Entered, 3, "a");
    this.video.receive(this.guest, "Page.documentOpened", { frame: { id: "far", parentId: "main" } }, "a");
    this.video.receive(this.guest, "Page.documentOpened", { frame: { id: "main" } }, String.empty);
    this.video.receive(this.guest, "Page.documentOpened", { frame: { id: "written", parentId: "main" } }, String.empty);
    await this.passAsync(0);

    const read = (method: string): string => this.guest.debugger.sent
      .filter(t => t.method === method)
      .map(t => String(Reflect.get(t.params, "contextId") ?? Reflect.get(t.params, "frameId")))
      .join(",");
    Assert.areEqual("3,1,4 written", `${read("Runtime.evaluate")} ${read("Page.createIsolatedWorld")}`);
    Assert.areEqual("a Runtime.evaluate", this.guest.debugger.framed.join(","));
    Assert.areEqual("true false", this.told.join("|"));
  }

  @TestMethod
  public async watchesAPageThatWritesItselfAnewBeforeItsFirstWorldIsKnown(): Promise<void> {
    this.video.receive(this.guest, "Page.documentOpened", { frame: { id: "main" } }, String.empty);
    await this.passAsync(0);

    Assert.areEqual("Page.createIsolatedWorld,Runtime.addBinding,Runtime.evaluate", this.guest.debugger.methods().join(","));
    Assert.areEqual(1, Number(Reflect.get(this.guest.debugger.sent.at(-1)?.params ?? {}, "contextId")));
  }

  @TestMethod
  @TestData("No frame for given id found", "")
  @TestData("Session with given id not found.", "")
  @TestData("Cannot find context with specified id", "")
  @TestData("Could not find object with given id", "")
  @TestData("Broken", "Web view 1 doesn't hear when a page's video moves to a small window or back: Error: Broken")
  public async logsOnlyAPageThatIsStillThereAndCantBeHeard(reason: string, expected: string): Promise<void> {
    this.guest.debugger.replies.set("Page.createIsolatedWorld", () => Promise.reject(new Error(reason)));
    this.showFrame("main");
    await this.passAsync(0);

    Assert.areEqual(expected, this.logs.join("|"));
  }

  @TestMethod
  public async findsAVideoInClosedRootsInsideEachOther(): Promise<void> {
    const guest = this.guest.debugger;
    const roots = [{ shadowRootType: "user-agent", backendNodeId: 1 }, { shadowRootType: "closed", backendNodeId: 2 }];
    guest.replies.set("Runtime.evaluate", () => Promise.resolve({ result: { objectId: "outer" } }));
    guest.replies.set("DOM.describeNode", t => Promise.resolve({ node: { shadowRoots: Reflect.get(t, "objectId") === "outer" ? roots : [{ shadowRootType: "open", backendNodeId: 3 }] } }));
    guest.replies.set("DOM.resolveNode", t => Promise.resolve({ object: { objectId: `root ${Reflect.get(t, "backendNodeId")}` } }));
    guest.replies.set("Runtime.callFunctionOn", t => Promise.resolve({ result: Reflect.get(t, "objectId") === "root 2" ? { objectId: "inner" } : { value: null } }));

    this.note(WebViewVideoNote.Hidden, 3, "a");
    await Condition.waitAsync(() => guest.methods().includes("Runtime.releaseObjectGroup"));

    Assert.areEqual("root 2,root 3", guest.sent.filter(t => t.method === "Runtime.callFunctionOn").map(t => String(Reflect.get(t.params, "objectId"))).join(","));
    Assert.areEqual("3,3", guest.sent.filter(t => t.method === "DOM.resolveNode").map(t => String(Reflect.get(t.params, "executionContextId"))).join(","));
    Assert.areEqual(guest.sent.length, guest.framed.filter(t => t.startsWith("a ")).length);
    Assert.areEqual(String.empty, `${this.told.join("|")}${this.logs.join("|")}`);
  }

  @TestMethod
  public async letsGoOnlyOfItsOwnObjectsOnceASearchEnds(): Promise<void> {
    const guest = this.guest.debugger;
    const readGroups = (method: string): readonly string[] => guest.sent.filter(t => t.method === method).map(t => String(Reflect.get(t.params, "objectGroup")));
    guest.replies.set("Runtime.evaluate", () => Promise.resolve({ result: { objectId: "holder" } }));
    guest.replies.set("DOM.describeNode", () => Promise.resolve({ node: {} }));

    this.note(WebViewVideoNote.Hidden);
    this.note(WebViewVideoNote.Hidden);
    await Condition.waitAsync(() => readGroups("Runtime.releaseObjectGroup").length === 2);

    Assert.areEqual(2, new Set(readGroups("Runtime.evaluate")).size);
    Assert.areEqual(readGroups("Runtime.evaluate").join(","), readGroups("Runtime.releaseObjectGroup").join(","));
  }

  @TestMethod
  @TestData(false, 0)
  @TestData(true, 20)
  public async endsItsSearchWhereNoClosedRootIsAndAfterTwentyOfThem(hasRoots: boolean, calls: number): Promise<void> {
    const guest = this.guest.debugger;
    guest.replies.set("Runtime.evaluate", () => Promise.resolve({ result: { objectId: "holder" } }));
    guest.replies.set("DOM.describeNode", () => Promise.resolve({ node: hasRoots ? { shadowRoots: [{ shadowRootType: "closed", backendNodeId: 1 }] } : {} }));
    guest.replies.set("DOM.resolveNode", () => Promise.resolve({ object: { objectId: "root" } }));
    guest.replies.set("Runtime.callFunctionOn", () => Promise.resolve({ result: { objectId: "holder" } }));
    guest.replies.set("Runtime.releaseObjectGroup", () => Promise.reject(new Error("gone")));

    this.note(WebViewVideoNote.Hidden);
    await Condition.waitAsync(() => guest.methods().includes("Runtime.releaseObjectGroup"));

    Assert.areEqual(calls, guest.methods().filter(t => t === "Runtime.callFunctionOn").length);
    Assert.areEqual(String.empty, this.logs.join("|"));
  }

  @TestMethod
  public async movesNoVideoWhileAnAgentControlsThePageAndNoneBeforeItsJudgeIsThere(): Promise<void> {
    const page = new FakeVideoPage();
    const video = new FakeVideo();
    try {
      const early = await page.askAsync(video);
      page.judge(true);
      const controlled = await page.askAsync(video);
      const { asked } = video;
      page.tell("enterpictureinpicture", video, true);
      page.judge(false);
      const free = await page.askAsync(video);

      Assert.areEqual("NotAllowedError NotAllowedError 0 opened 1", [early, controlled, asked, free, video.asked].join(" "));
      Assert.areEqual("The video stays in the page: an agent controls it.", page.warnings.join("|"));
      Assert.areEqual("true 0", `${page.document.exits > 0} ${page.notes.length}`);
      Assert.areEqual("NotAllowedError", await page.askAsync({}));
    }
    finally {
      page.restore();
    }
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async followsAVideoAlsoWhereItsEventsDontReachTheDocument(isInDocument: boolean): Promise<void> {
    const page = new FakeVideoPage();
    const video = new FakeVideo();
    try {
      page.judge(false);
      if (!isInDocument)
        await page.askAsync(video);
      await page.askAsync(isInDocument ? new FakeVideo() : video);
      page.tell("enterpictureinpicture", video, isInDocument);
      page.judge(true);
      page.tell("leavepictureinpicture", video, isInDocument);
      page.tell("leavepictureinpicture", video, isInDocument);
      video.paused = true;
      page.tell("pause", video);

      Assert.areEqual("Entered,PlaysOn,Paused", page.notes.join(","));
      Assert.areEqual(0, page.document.exits);
    }
    finally {
      page.restore();
    }
  }

  @TestMethod
  @TestData("paused", "Unknown")
  @TestData("just paused", "Stays")
  @TestData("just paused unseen", "Unknown")
  @TestData("just paused unheard", "Stays")
  @TestData("ended", "Stays")
  @TestData("emptied", "Stays")
  @TestData("disabled", "Stays")
  @TestData("forbidden for a moment", "Stays")
  @TestData("forbidden just now", "Stays")
  @TestData("taken out of the page", "Stays")
  @TestData("left by the page", "Stays")
  public saysWhatTheVideoDoesWhenItLeaves(state: string, expected: string): void {
    const page = new FakeVideoPage();
    const video = new FakeVideo();
    try {
      page.judge(false);
      page.leaveByPage();
      page.tell("enterpictureinpicture", video, true);
      page.document.isHidden = state.endsWith("unseen") || state.endsWith("unheard");
      video.webkitAudioDecodedByteCount = state.endsWith("unheard") ? 5 : 0;
      video.paused = state.includes("paused");
      video.ended = state === "ended";
      video.readyState = state === "emptied" ? 0 : 4;
      video.disablePictureInPicture = state === "disabled";
      video.isConnected = state !== "taken out of the page";
      if (state.startsWith("forbidden"))
        video.onForbid?.(state.endsWith("now"));
      if (video.paused)
        page.tell("pause", video);
      page.time += state === "paused" ? 150 : 149;
      if (state === "left by the page")
        page.leaveByPage();
      page.tell("leavepictureinpicture", video, true);

      Assert.areEqual(`Entered,${expected}`, page.notes.join(","));
    }
    finally {
      page.restore();
    }
  }

  @TestMethod
  public saysThatASilentVideoNobodySeesPausesOnItsOwn(): void {
    const page = new FakeVideoPage();
    const video = new FakeVideo();
    try {
      page.judge(false);
      page.tell("enterpictureinpicture", video, true);
      page.document.isHidden = true;
      page.tell("leavepictureinpicture", video, true);
      page.tell("pause", video);

      Assert.areEqual("Entered,PlaysOn", page.notes.join(","));
    }
    finally {
      page.restore();
    }
  }

  @TestMethod
  @TestData(true, "Asked")
  @TestData(false, "")
  public async tellsThatAVideoIsAskedForOnlyOnceThePersonPressed(isActive: boolean, expected: string): Promise<void> {
    const page = new FakeVideoPage();
    try {
      page.judge(false);
      page.activation.isActive = isActive;
      await page.askAsync(new FakeVideo());

      Assert.areEqual(expected, page.notes.join(","));
    }
    finally {
      page.restore();
    }
  }

  @TestMethod
  @TestData("pointerup", null, "div", 0)
  @TestData("pointerup", null, "my-player", 1)
  @TestData("keyup", "Enter", "video", 39)
  @TestData("keyup", " ", "h2", 39)
  public findsAVideoInOpenRootsForTwoSecondsAfterAPress(name: string, key: string | null, element: string, turns: number): void {
    const page = new FakeVideoPage();
    const video = new FakeVideo();
    try {
      page.judge(false);
      page.press(name, true, element, key ?? undefined);
      page.press(name, true, element, key ?? undefined);
      page.passTurns(turns);
      page.document.pictureInPictureElement = new FakeVideoHolder(new FakeVideoHolder(video, true), true);
      page.passTurns(1);
      page.passTurns(1);
      page.tell("leavepictureinpicture", video);
      page.document.pictureInPictureElement = null;
      page.passTurns(50);

      Assert.areEqual("Entered,PlaysOn", page.notes.join(","));
      Assert.isFalse(page.isLooking);
    }
    finally {
      page.restore();
    }
  }

  @TestMethod
  @TestData("keyup", "a", "div")
  @TestData("keyup", "Shift", "body")
  @TestData("pointerup", null, "a")
  @TestData("pointerup", null, "button")
  @TestData("pointerup", null, "h7")
  @TestData("pointerup", null, null)
  @TestData("keyup", "Enter", "textarea")
  public looksForNoVideoAfterAPressThatCannotReachTheEnginesVideoButtons(name: string, key: string | null, element: string | null): void {
    const page = new FakeVideoPage();
    try {
      page.judge(false);
      page.document.pictureInPictureElement = new FakeVideo();
      page.press(name, true, element ?? String.empty, key ?? undefined);

      Assert.isFalse(page.isLooking);
      Assert.areEqual("", page.notes.join(","));
    }
    finally {
      page.restore();
    }
  }

  @TestMethod
  public hidesTheVideoButtonAtOnceWhenAnAgentTakesTheView(): void {
    const page = new FakeVideoPage();
    try {
      page.judge(false);
      page.noteHiddenButton();
      Assert.areEqual("", page.notes.join(","));

      page.judge(true);

      Assert.areEqual("Button hidden", page.notes.join(","));
    }
    finally {
      page.restore();
    }
  }

  @TestMethod
  public asksTheHostForAVideoInAClosedRootOnceAndFollowsItFromThere(): void {
    const page = new FakeVideoPage();
    const video = new FakeVideo();
    const holder = new FakeVideoHolder(video, false);
    const nested = new FakeVideoHolder(holder, true);
    try {
      page.judge(false);
      page.document.pictureInPictureElement = nested;
      page.press();
      const inside = page.followIn(new FakeVideoRoot(holder));
      const end = page.followIn(holder.root);
      page.press();
      page.passTurns(50);
      page.tell("leavepictureinpicture", video);

      Assert.areEqual("Hidden,Entered,PlaysOn", page.notes.join(","));
      Assert.isTrue(inside === holder);
      Assert.isNull(end);
    }
    finally {
      page.restore();
    }
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public leavesAtOnceWithAVideoInARootWhileAnAgentControlsThePageButKeepsThePersons(isOpen: boolean): void {
    const page = new FakeVideoPage();
    const persons = new FakeVideo();
    try {
      page.judge(false);
      page.document.pictureInPictureElement = new FakeVideoHolder(persons, isOpen);
      page.followIn(new FakeVideoRoot(persons));
      page.judge(true);
      page.press();
      const kept = page.document.exits;
      page.tell("leavepictureinpicture", persons);
      page.document.pictureInPictureElement = new FakeVideoHolder(new FakeVideo(), isOpen);
      page.passTurns(1);

      Assert.areEqual("0 1 Entered,PlaysOn", `${kept} ${page.document.exits} ${page.notes.join(",")}`);
    }
    finally {
      page.restore();
    }
  }

  @TestMethod
  public hearsAPageAgainOnceItHasWrittenItselfAnew(): void {
    const page = new FakeVideoPage();
    const video = new FakeVideo();
    try {
      page.judge(false);
      page.openDocument(video);
      page.tell("enterpictureinpicture", video, true);
      const before = page.notes.join(",");
      page.watchAgain();
      page.watchAgain();
      page.tell("enterpictureinpicture", video, true);
      page.leaveByPage();
      page.tell("leavepictureinpicture", video, true);

      Assert.areEqual(String.empty, before);
      Assert.areEqual("Entered,Stays", page.notes.join(","));
    }
    finally {
      page.restore();
    }
  }

  @TestMethod
  @TestData(true, "Entered|Stays")
  @TestData(false, "Entered,Stays|")
  public keepsAVideoThatIsOutWhenThePageWritesItselfAnew(isSmall: boolean, expected: string): void {
    const page = new FakeVideoPage();
    const video = new FakeVideo();
    try {
      page.judge(false);
      page.tell("enterpictureinpicture", video, true);
      page.openDocument(video);
      video.isConnected = false;
      video.isSmall = isSmall;
      page.watchAgain();
      const written = page.notes.splice(0).join(",");
      page.tell("leavepictureinpicture", video);

      Assert.areEqual(expected, `${written}|${page.notes.join(",")}`);
    }
    finally {
      page.restore();
    }
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public asksForNoPageBackThatWroteItselfAnewWhileItsVideoWasOut(isWatchedAgain: boolean): void {
    const page = new FakeVideoPage();
    const video = new FakeVideo();
    try {
      page.judge(false);
      video.isConnected = false;
      page.tell("enterpictureinpicture", video, true);
      page.openDocument();
      if (isWatchedAgain)
        page.watchAgain();
      page.tell("leavepictureinpicture", video);
      page.watchAgain();
      page.tell("enterpictureinpicture", video);
      page.tell("leavepictureinpicture", video);

      Assert.areEqual("Entered,Stays,Entered,PlaysOn", page.notes.join(","));
    }
    finally {
      page.restore();
    }
  }

  @TestMethod
  public listensForNoEndOfAPageSoTheEngineDropsARemovedFrameAtOnce(): void {
    const page = new FakeVideoPage();
    try {
      page.judge(false);
      page.tell("enterpictureinpicture", new FakeVideo(), true);
      page.watchAgain();

      Assert.isTrue(page.heardNames.includes("leavepictureinpicture"));
      Assert.areEqual("", page.heardNames.filter(t => ["pagehide", "unload", "beforeunload"].includes(t)).join(","));
    }
    finally {
      page.restore();
    }
  }

  @TestMethod
  public followsOnlyTheRealMovesOfAVideo(): void {
    const page = new FakeVideoPage();
    const video = new FakeVideo();
    const hidden = new FakeVideoHolder(new FakeVideo(), false);
    try {
      page.judge(false);
      page.tell("enterpictureinpicture", video, true, false);
      const early = page.notes.length;
      page.tell("leavepictureinpicture", video, true, false);
      page.tell("enterpictureinpicture", video, true);
      page.tell("leavepictureinpicture", video, true, false);
      video.paused = true;
      page.tell("pause", video, false, false);
      page.tell("leavepictureinpicture", video, true);
      page.tell("pause", video, false, false);
      page.document.pictureInPictureElement = hidden;
      page.press("pointerup", false);

      Assert.areEqual("0 Entered,Unknown", `${early} ${page.notes.join(",")}`);
      Assert.isFalse(page.isLooking);
    }
    finally {
      page.restore();
    }
  }

  @TestMethod
  public async notesALeaveInThePageItIsMeantForAlsoWhenAnotherPageAsksForIt(): Promise<void> {
    const page = new FakeVideoPage();
    const own = new FakeVideo();
    const other = new FakePrintDocument();
    const heard = new Set<string>();
    other.addEventListener("key-1.leave", t => heard.add(t.type));
    try {
      page.judge(false);
      page.tell("enterpictureinpicture", own, true);
      await page.leaveOther(other);
      page.tell("leavepictureinpicture", own, true);

      Assert.areEqual("1 1 Entered,PlaysOn", `${heard.size} ${other.exits} ${page.notes.join(",")}`);
    }
    finally {
      page.restore();
    }
  }

  private create(view: string, told: string[]): WebViewSmallVideo {
    this.guest.debugger.replies.set("Page.createIsolatedWorld", t => {
      this.contexts += 1;
      this.worlds.set(String(Reflect.get(t, "frameId")), this.contexts);
      return Promise.resolve({ executionContextId: this.contexts });
    });
    return new WebViewSmallVideo(view, this.window, (t, signal) => this.clock.waitAsync(t, signal), () => this.isAgents, (isOpen, isAskedBack) => told.push(`${isOpen} ${isAskedBack}`),
      t => this.logs.push(t));
  }

  private async showFramesAsync(): Promise<void> {
    for (const id of ["main", "child", "far"])
      this.showFrame(id);
    await this.passAsync(0);
  }

  private showFrame(id: string): void {
    this.video.receive(this.guest, "Page.frameNavigated", { frame: id === "main" ? { id } : { id, parentId: "main" } }, WebViewSmallVideoTests.sessionOf(id));
  }

  private noteFrom(frame: string, note: WebViewVideoNote): void {
    this.note(note, this.worlds.get(frame), WebViewSmallVideoTests.sessionOf(frame));
  }

  private async passAsync(milliseconds: number): Promise<void> {
    this.clock.advance(milliseconds);
    await yieldTurn();
  }

  private noteIn(video: WebViewSmallVideo, payload: string): void {
    video.receive(this.guest, "Runtime.bindingCalled", { name: "noldovaNoteVideo", payload, executionContextId: 1 }, String.empty);
  }

  private note(note: WebViewVideoNote, context: number = 1, session: string = String.empty): void {
    this.video.receive(this.guest, "Runtime.bindingCalled", { name: "noldovaNoteVideo", payload: note, executionContextId: context }, session);
  }

  private static sessionOf(frame: string): string {
    return frame === "far" ? "a" : String.empty;
  }
}
