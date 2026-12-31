/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mock } from "node:test";
import { setImmediate } from "node:timers/promises";

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { Failure, FailureCode, Response, ShellMethods } from "@noldova/desktop.protocol";

import { MicrophoneEnd } from "../../src/enums/microphone-end.js";
import { FakeRuntimeConnection } from "../fixtures/fake-runtime-connection.fixture.js";
import { MicrophoneFixture } from "../fixtures/microphone.fixture.js";

@TestClass
export class MicrophoneControlTests {
  private static readonly SOUND: Uint8Array = new Uint8Array(Int16Array.from([16_384, -16_384]).buffer);

  @TestMethod
  public async startsAtAPressTellsTheRuntimeFirstAndPassesWhatItHears(): Promise<void> {
    const fixture = new MicrophoneFixture();
    const open = fixture.open(1);
    const other = fixture.open(2);
    const before = [fixture.control.readState(open), fixture.host.openCount].join(",");

    await fixture.pressAsync(open);
    const starting = [fixture.control.readState(open), fixture.control.readState(other), fixture.host.openCount].join(",");
    fixture.host.last?.onOpened();
    fixture.host.last?.onSound(MicrophoneControlTests.SOUND);
    fixture.host.last?.onSound(new Uint8Array());
    await setImmediate();
    const listening = fixture.control.readState(open);
    fixture.control.end(MicrophoneEnd.Stopped);
    fixture.control.end(MicrophoneEnd.Stopped);

    Assert.areEqual("Off,0", before);
    Assert.areEqual("Starting,Elsewhere,1", starting);
    Assert.areEqual("Listening", listening);
    Assert.areEqual("Started 1 1|Heard 1 1 AEAAwA==|Ended 1 1", fixture.told());
    Assert.areEqual("Starting,Listening,Off", fixture.shown(open));
    Assert.areEqual("Elsewhere,Elsewhere,Off", fixture.shown(other));
    Assert.areEqual("0.500", fixture.levels(open));
    Assert.areEqual("", fixture.levels(other));
    Assert.areEqual(0, fixture.host.openCount);
    Assert.areEqual("The microphone was closed: Stopped.", fixture.logs.join("|"));
  }

  @TestMethod
  @TestData("notAllowed")
  @TestData("hidden")
  @TestData("minimized")
  @TestData("unfocused")
  @TestData("gone")
  @TestData("unplaced")
  @TestData("invalidPlace")
  @TestData("beside")
  public async startsNothingWithoutAYesOrAButtonInAWindowInFront(state: string): Promise<void> {
    const fixture = new MicrophoneFixture();
    const open = fixture.open(1);
    const window = fixture.window(open);
    fixture.isAllowed = state !== "notAllowed";
    window.isShown = state !== "hidden";
    window.isMinimizedNow = state === "minimized";
    window.isFocusedNow = state !== "unfocused";
    window.isGone = state === "gone";
    if (state === "unplaced")
      fixture.control.tellPlace(open, null);
    if (state === "invalidPlace")
      fixture.control.tellPlace(open, { x: "left" });

    await fixture.pressAsync(open, state === "beside" ? 10 : undefined);

    Assert.areEqual("", fixture.told());
    Assert.areEqual(0, fixture.host.openCount);
    Assert.areEqual(state === "invalidPlace" ? 1 : 0, fixture.logs.filter(t => t.startsWith("The window named no place for its microphone button that can be used: ")).length);
  }

  @TestMethod
  public async startsNothingForMouseEventsATouchMade(): Promise<void> {
    const fixture = new MicrophoneFixture();
    const open = fixture.open(1);
    const contents = fixture.contents(open);

    for (const type of ["touchStart", "touchEnd"])
      contents.sendInput(type);
    await fixture.pressAsync(open);
    const touched = fixture.host.openCount;
    fixture.time += 1000;
    contents.pressMouse("mouseDown", "left", 110, 210);
    contents.sendInput("touchStart");
    contents.pressMouse("mouseUp", "left", 110, 210);
    await setImmediate();

    Assert.areEqual(0, touched);
    Assert.areEqual(0, fixture.host.openCount);
  }

  @TestMethod
  public async dropsAPressWhenAnotherInputComesBetweenAndKeepsItThroughTheMousesOwn(): Promise<void> {
    using fixture = new MicrophoneFixture();
    const open = fixture.open(1);
    const contents = fixture.contents(open);
    const pressThroughAsync = async (type: string): Promise<number> => {
      contents.pressMouse("mouseDown", "left", 110, 210);
      contents.sendInput(type);
      contents.pressMouse("mouseUp", "left", 110, 210);
      await setImmediate();
      return fixture.host.openCount;
    };

    const counts = [await pressThroughAsync("keyDown"), await pressThroughAsync("mouseLeave"), await pressThroughAsync("mouseMove")];

    Assert.areEqual("0,0,1", counts.join(","));
  }

  @TestMethod
  @TestData("blur", "WindowLeft")
  @TestData("hide", "WindowLeft")
  @TestData("minimize", "WindowLeft")
  @TestData("closed", "WindowLeft")
  @TestData("page", "PageLeft")
  @TestData("crash", "PageLeft")
  public async endsWhenItsWindowOrItsPageGoesAndNotWithAnotherWindows(event: string, reason: string): Promise<void> {
    const fixture = new MicrophoneFixture();
    const open = fixture.open(1);
    const other = fixture.open(2);
    const act = (target: typeof open): void => {
      if (event === "page")
        fixture.contents(target).startLoading();
      else if (event === "crash")
        fixture.contents(target).goAway("crashed");
      else if (event === "closed")
        fixture.window(target).destroy();
      else
        fixture.window(target).change(event);
    };
    await fixture.listenAsync(open);

    act(other);
    const kept = fixture.host.openCount;
    act(open);

    Assert.areEqual(1, kept);
    Assert.areEqual(0, fixture.host.openCount);
    Assert.areEqual(`The microphone was closed: ${reason}.`, fixture.logs.join("|"));
    Assert.isTrue(fixture.told().endsWith("|Ended 1 1"), fixture.told());
  }

  @TestMethod
  public async tellsNothingToAPageThatIsGone(): Promise<void> {
    const fixture = new MicrophoneFixture();
    const open = fixture.open(1);
    const other = fixture.open(2);
    await fixture.listenAsync(open);
    const told = fixture.contents(open).sent.length;

    fixture.contents(open).crashed = true;
    fixture.contents(open).goAway("crashed");

    Assert.areEqual(told, fixture.contents(open).sent.length);
    Assert.areEqual("desktop:microphoneState,Off", fixture.contents(other).sent.at(-1)?.join(","));
  }

  @TestMethod
  public async keepsListeningThroughAMoveInsideThePageAndAFrameOfIt(): Promise<void> {
    using fixture = new MicrophoneFixture();
    const open = fixture.open(1);
    await fixture.listenAsync(open);

    fixture.contents(open).startFrameLoading(true);
    fixture.contents(open).startFrameLoading(false);

    Assert.areEqual("1,Listening", [fixture.host.openCount, fixture.control.readState(open)].join(","));
  }

  @TestMethod
  @TestData("page")
  @TestData("crash")
  public async needsThePlaceAgainFromANewPage(event: string): Promise<void> {
    const fixture = new MicrophoneFixture();
    const open = fixture.open(1);

    if (event === "page")
      fixture.contents(open).startLoading();
    else
      fixture.contents(open).goAway("crashed");
    fixture.time += 1000;
    await fixture.pressAsync(open);

    Assert.areEqual(0, fixture.host.openCount);
  }

  @TestMethod
  @TestData("move")
  @TestData("resize")
  public async waitsForAWindowThatMovedOrChangedItsSize(event: string): Promise<void> {
    using fixture = new MicrophoneFixture();
    const open = fixture.open(1);

    fixture.window(open).change(event);
    await fixture.pressAsync(open);
    const early = fixture.host.openCount;
    fixture.time += 1000;
    await fixture.pressAsync(open);

    Assert.areEqual("0,1", [early, fixture.host.openCount].join(","));
  }

  @TestMethod
  public async losesAPressWhoseWindowLeavesTheFrontUnderIt(): Promise<void> {
    const fixture = new MicrophoneFixture();
    const open = fixture.open(1);

    fixture.contents(open).pressMouse("mouseDown", "left", 110, 210);
    fixture.window(open).change("blur");
    fixture.contents(open).pressMouse("mouseUp", "left", 110, 210);
    await setImmediate();

    Assert.areEqual(0, fixture.host.openCount);
  }

  @TestMethod
  @TestData("starting", "stop")
  @TestData("starting", "time")
  @TestData("listening", "stop")
  @TestData("listening", "time")
  @TestData("listening", "lost")
  @TestData("idle", "stop")
  @TestData("idle", "lock")
  public async startsNothingAtAPressThatBeganBeforeAnEnd(state: string, end: string): Promise<void> {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      using fixture = new MicrophoneFixture();
      const open = fixture.open(1);
      const other = fixture.open(2);
      const contents = fixture.contents(open);
      if (state !== "idle")
        await fixture.pressAsync(open);
      if (state === "listening")
        fixture.host.last?.onOpened();
      const before = fixture.host.listeners.length;

      for (const pressed of [contents, fixture.contents(other)])
        pressed.pressMouse("mouseDown", "left", 110, 210);
      if (end === "time")
        mock.timers.tick(300_000);
      else if (end === "lost")
        fixture.control.loseReceiver({ attempt: 1 });
      else
        fixture.control.end(end === "lock" ? MicrophoneEnd.ScreenLocked : MicrophoneEnd.Stopped);
      for (const released of [contents, fixture.contents(other)])
        released.pressMouse("mouseUp", "left", 110, 210);
      await setImmediate();
      const after = fixture.host.listeners.length;
      await fixture.pressAsync(open);

      Assert.areEqual([before, before, before + 1].join(","), [before, after, fixture.host.listeners.length].join(","));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async startsNothingWhenItIsNoLongerAllowedAtTheRelease(): Promise<void> {
    using fixture = new MicrophoneFixture();
    const contents = fixture.contents(fixture.open(1));

    contents.pressMouse("mouseDown", "left", 110, 210);
    fixture.isAllowed = false;
    contents.pressMouse("mouseUp", "left", 110, 210);
    await setImmediate();

    Assert.areEqual(0, fixture.host.listeners.length);
    Assert.areEqual(String.empty, fixture.told());
  }

  @TestMethod
  public async dropsAPressHeldInAnotherWindowWhenOneStarts(): Promise<void> {
    using fixture = new MicrophoneFixture();
    const open = fixture.open(1);
    const other = fixture.open(2);

    fixture.contents(other).pressMouse("mouseDown", "left", 110, 210);
    await fixture.pressAsync(open);
    fixture.answer(false);
    fixture.host.last?.onSound(MicrophoneControlTests.SOUND);
    await setImmediate();
    fixture.answer(true);
    fixture.contents(other).pressMouse("mouseUp", "left", 110, 210);
    await setImmediate();

    Assert.areEqual(1, fixture.host.listeners.length);
  }

  @TestMethod
  @TestData("notAllowed", "Stopped")
  @TestData("unfocused", "WindowLeft")
  public async opensNoMicrophoneWhenItMayNoLongerStartOnceTheRuntimeAnswered(state: string, reason: string): Promise<void> {
    const fixture = new MicrophoneFixture();
    const open = fixture.open(1);
    const answer = Promise.withResolvers<Response>();
    fixture.connection.deferred.set(ShellMethods.microphone.text, () => answer.promise);

    await fixture.pressAsync(open);
    fixture.isAllowed = state !== "notAllowed";
    fixture.window(open).isFocusedNow = state !== "unfocused";
    answer.resolve(Response.success("r", true));
    await setImmediate();

    Assert.areEqual(0, fixture.host.listeners.length);
    Assert.areEqual(`The microphone was closed: ${reason}.`, fixture.logs.join("|"));
  }

  @TestMethod
  public async endsBeforeAnySoundWhenItsOwnReceiverIsLost(): Promise<void> {
    const fixture = new MicrophoneFixture();
    await fixture.pressAsync(fixture.open(1));

    fixture.control.loseReceiver({ attempt: 2 });
    fixture.control.loseReceiver({ attempt: "1" });
    const kept = fixture.host.openCount;
    fixture.control.loseReceiver({ attempt: 1 });

    Assert.areEqual("1,0", [kept, fixture.host.openCount].join(","));
    Assert.areEqual(2, fixture.logs.length);
    Assert.isTrue(fixture.logs[0]?.startsWith("The runtime's event desktop.microphoneReceiverLost could not be passed to the window") === true, fixture.logs[0]);
    Assert.areEqual("The microphone was closed: ReceiverLost.", fixture.logs[1]);
  }

  @TestMethod
  public async opensNoMicrophoneWhenTheRuntimeDoesNotTakeIt(): Promise<void> {
    const refused = new MicrophoneFixture();
    refused.answer(false);
    const failed = new MicrophoneFixture();
    failed.connection.answers.set(ShellMethods.microphone.text, Response.failure("r", new Failure(FailureCode.Internal, "Broken.")));
    const unconnected = new MicrophoneFixture();
    unconnected.current = null;

    for (const fixture of [refused, failed, unconnected]) {
      const open = fixture.open(1);
      await fixture.pressAsync(open);

      Assert.areEqual(0, fixture.host.listeners.length);
      Assert.areEqual("Starting,Off", fixture.shown(open));
      Assert.areEqual("The microphone was closed: ReceiverLost.", fixture.logs.join("|"));
    }
  }

  @TestMethod
  public async opensNoMicrophoneWhenItEndedBeforeTheRuntimeAnswered(): Promise<void> {
    for (const isTaken of [true, false]) {
      const fixture = new MicrophoneFixture();
      const open = fixture.open(1);
      const answer = Promise.withResolvers<Response>();
      fixture.connection.deferred.set(ShellMethods.microphone.text, () => answer.promise);

      await fixture.pressAsync(open);
      fixture.control.end(MicrophoneEnd.ScreenLocked);
      answer.resolve(Response.success("r", isTaken));
      await setImmediate();

      Assert.areEqual(0, fixture.host.listeners.length);
      Assert.areEqual("The microphone was closed: ScreenLocked.", fixture.logs.join("|"));
    }
  }

  @TestMethod
  public async startsOnceAtATimeAndIgnoresWhatAnEndedOneStillSays(): Promise<void> {
    using fixture = new MicrophoneFixture();
    const open = fixture.open(1);
    const other = fixture.open(2);
    await fixture.listenAsync(open);

    await fixture.pressAsync(other);
    const both = fixture.host.listeners.length;
    const ended = fixture.host.last;
    fixture.control.end(MicrophoneEnd.Stopped);
    await fixture.pressAsync(other);
    ended?.onOpened();
    ended?.onSound(MicrophoneControlTests.SOUND);
    ended?.onFailed("Late.");
    await setImmediate();

    Assert.areEqual(1, both);
    Assert.areEqual("Starting", fixture.control.readState(other));
    Assert.areEqual("Started 1 1|Ended 1 1|Started 2 2", fixture.told());
    Assert.areEqual("The microphone was closed: Stopped.", fixture.logs.join("|"));
  }

  @TestMethod
  public async endsWhenTheMicrophoneFailsOrCannotOpen(): Promise<void> {
    const failing = new MicrophoneFixture();
    await failing.pressAsync(failing.open(1));
    failing.host.last?.onFailed("NotFoundError");
    const throwing = new MicrophoneFixture();
    throwing.host.openFailure = new Error("No page.");
    await throwing.pressAsync(throwing.open(1));

    Assert.areEqual("The microphone gave no sound: NotFoundError|The microphone was closed: Failed.", failing.logs.join("|"));
    Assert.areEqual("The microphone gave no sound: Error: No page.|The microphone was closed: Failed.", throwing.logs.join("|"));
    Assert.areEqual("0,0", [failing.host.openCount, throwing.host.openCount].join(","));
    Assert.areEqual("Started 1 1|Ended 1 1", throwing.told());
  }

  @TestMethod
  public async endsWhenTheRuntimeNoLongerTakesTheSoundOrFallsBehind(): Promise<void> {
    const leaving = new MicrophoneFixture();
    await leaving.listenAsync(leaving.open(1));
    leaving.answer(false);
    leaving.host.last?.onSound(MicrophoneControlTests.SOUND);
    await setImmediate();
    const slow = new MicrophoneFixture();
    await slow.listenAsync(slow.open(1));
    const answer = Promise.withResolvers<Response>();
    slow.connection.deferred.set(ShellMethods.microphone.text, () => answer.promise);
    for (let i = 0; i < 30; i++)
      slow.host.last?.onSound(MicrophoneControlTests.SOUND);
    const waiting = slow.host.openCount;
    slow.host.last?.onSound(MicrophoneControlTests.SOUND);

    Assert.areEqual("The microphone was closed: ReceiverLost.", leaving.logs.join("|"));
    Assert.areEqual(1, waiting);
    Assert.areEqual(0, slow.host.openCount);
    Assert.areEqual("The microphone was closed: ReceiverLost.", slow.logs.join("|"));
  }

  @TestMethod
  public async passesTheSoundOnlyToTheRuntimeItStartedWith(): Promise<void> {
    const fixture = new MicrophoneFixture();
    await fixture.listenAsync(fixture.open(1));
    const next = new FakeRuntimeConnection();
    fixture.current = next;

    fixture.host.last?.onSound(MicrophoneControlTests.SOUND);
    fixture.control.end(MicrophoneEnd.Stopped);

    Assert.areEqual(0, next.calls.length);
    Assert.areEqual("Started 1 1|Heard 1 1 AEAAwA==|Ended 1 1", fixture.told());
  }

  @TestMethod
  public async endsAfterFiveMinutes(): Promise<void> {
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const fixture = new MicrophoneFixture();
      const open = fixture.open(1);
      await fixture.listenAsync(open);

      mock.timers.tick(299_999);
      const before = fixture.host.openCount;
      mock.timers.tick(1);
      await fixture.listenAsync(open);
      fixture.control.end(MicrophoneEnd.Stopped);
      mock.timers.tick(300_000);

      Assert.areEqual(1, before);
      Assert.areEqual("The microphone was closed: TimeOver.|The microphone was closed: Stopped.", fixture.logs.join("|"));
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public toldAPlaceForAWindowItDoesNotFollowItDoesNothing(): void {
    const fixture = new MicrophoneFixture();
    const open = fixture.open(1);
    fixture.window(open).destroy();

    fixture.control.tellPlace(open, MicrophoneFixture.PLACE);
    fixture.control.tellPlace(open, "here");

    Assert.areEqual(0, fixture.logs.length);
  }
}
