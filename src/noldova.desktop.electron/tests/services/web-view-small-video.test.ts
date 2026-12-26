/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { WebViewVideoNote } from "../../src/enums/web-view-video-note.js";
import { WebViewSmallVideo } from "../../src/services/web-view-small-video.js";
import { FakeClock } from "../fixtures/fake-clock.fixture.js";
import { FakeVideo } from "../fixtures/fake-video.fixture.js";
import { FakeVideoPage } from "../fixtures/fake-video-page.fixture.js";
import { FakeWebViewContents } from "../fixtures/fake-web-view-contents.fixture.js";

@TestClass
export class WebViewSmallVideoTests {
  private readonly clock: FakeClock = new FakeClock();
  private readonly told: string[] = [];
  private readonly video: WebViewSmallVideo = new WebViewSmallVideo((t, signal) => this.clock.waitAsync(t, signal),
    (isOpen, isAskedBack) => this.told.push(`${isOpen} ${isAskedBack}`));

  @TestMethod
  public async hearsOnlyItsOwnWorldInThePageAndInAFrame(): Promise<void> {
    const guest = new FakeWebViewContents(5);

    await WebViewSmallVideo.hearAsync(guest);
    await WebViewSmallVideo.hearAsync(guest, "frame-1");

    Assert.areEqual(Array.from({ length: 2 }, () => JSON.stringify({ name: "noldovaNoteVideo", executionContextName: "noldova.prints" })).join("|"),
      guest.debugger.sent.map(t => JSON.stringify(t.params)).join("|"));
    Assert.areEqual("frame-1 Runtime.addBinding", guest.debugger.framed.join(","));
  }

  @TestMethod
  @TestData("Runtime.bindingCalled", "noldovaNoteVideo", true)
  @TestData("Runtime.bindingCalled", "noldovaNoteHistory", false)
  @TestData("Page.frameNavigated", "noldovaNoteVideo", false)
  public takesOnlyItsOwnCalls(method: string, name: string, isTaken: boolean): void {
    Assert.areEqual(isTaken, this.video.receive(method, { name, payload: WebViewVideoNote.Entered, executionContextId: 1 }, String.empty));
    Assert.areEqual(isTaken ? "true false" : String.empty, this.told.join("|"));
  }

  @TestMethod
  @TestData(WebViewVideoNote.Unknown, "false true")
  @TestData(WebViewVideoNote.Stays, "false false")
  public tellsAtOnceWhetherThePageIsAskedBackWhenTheVideoSaysIt(note: WebViewVideoNote, expected: string): void {
    this.note(note);
    this.note(WebViewVideoNote.Entered);
    this.note(note);
    this.note(note);

    Assert.areEqual(`true false|${expected}`, this.told.join("|"));
    Assert.areEqual(0, this.clock.pending);
  }

  @TestMethod
  public async waitsForThePauseCloseMakesBeforeItSaysThatThePageIsAskedBack(): Promise<void> {
    this.note(WebViewVideoNote.Entered);
    this.note(WebViewVideoNote.PlaysOn);
    const early = this.told.join("|");
    this.note(WebViewVideoNote.Paused, 2);
    const other = this.told.join("|");
    this.note(WebViewVideoNote.Paused);
    this.note(WebViewVideoNote.Paused);
    this.note(WebViewVideoNote.Entered);
    this.note(WebViewVideoNote.PlaysOn);
    this.clock.advance(150);
    await Promise.resolve();

    Assert.areEqual("true false|true false", `${early}|${other}`);
    Assert.areEqual("true false|false false|true false|false true", this.told.join("|"));
    Assert.areEqual(0, this.clock.pending);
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
  public asksNoPageBackWhenItsFrameOrThePageItselfEnds(): void {
    this.note(WebViewVideoNote.Entered, 1, "frame-1");
    this.video.endSession("frame-2");
    const other = this.told.join("|");
    this.video.endSession("frame-1");
    this.note(WebViewVideoNote.Entered);
    this.video.reset();
    this.note(WebViewVideoNote.Entered);
    this.note(WebViewVideoNote.PlaysOn);
    this.video.reset();
    this.video.reset();

    Assert.areEqual("true false", other);
    Assert.areEqual("true false|false false|true false|false false|true false|false false", this.told.join("|"));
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
  @TestData("left by the page", "Stays")
  public saysWhatTheVideoDoesWhenItLeaves(state: string, expected: string): void {
    const page = new FakeVideoPage();
    const video = new FakeVideo();
    try {
      page.judge(false);
      page.leaveByPage();
      page.tell("enterpictureinpicture", video, true);
      page.document.hidden = state.endsWith("unseen") || state.endsWith("unheard");
      video.webkitAudioDecodedByteCount = state.endsWith("unheard") ? 5 : 0;
      video.paused = state.includes("paused");
      video.ended = state === "ended";
      video.readyState = state === "emptied" ? 0 : 4;
      video.disablePictureInPicture = state === "disabled";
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
  public saysThatASilentVideoNobodySeesPausesOnItsOwnAndThatAPageGoesWithItsVideo(): void {
    const page = new FakeVideoPage();
    const video = new FakeVideo();
    try {
      page.judge(false);
      page.unload();
      page.tell("enterpictureinpicture", video, true);
      page.document.hidden = true;
      page.tell("leavepictureinpicture", video, true);
      page.tell("pause", video);
      page.tell("enterpictureinpicture", video, true);
      page.unload();
      page.unload();

      Assert.areEqual("Entered,PlaysOn,Entered,Stays", page.notes.join(","));
    }
    finally {
      page.restore();
    }
  }

  private note(note: WebViewVideoNote, context: number = 1, session: string = String.empty): void {
    this.video.receive("Runtime.bindingCalled", { name: "noldovaNoteVideo", payload: note, executionContextId: context }, session);
  }
}
