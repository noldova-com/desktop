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
import { Failure, FailureCode, PreShellData, Response, ShellMethods, WindowStateWrites } from "@noldova/desktop.protocol";
import { CallUnansweredException, ConnectionClosedException, PreShellDataFoundException } from "@noldova/desktop.runtime";
import type { IIpcEvent } from "@noldova/desktop.electron";

import type { ILayoutHandover } from "../../src/interfaces/i-layout-handover.js";
import { KnownDevice } from "../../src/models/known-device.js";
import { WindowRegistry } from "../../src/models/window-registry.js";
import { LayoutKeeper } from "../../src/services/layout-keeper.js";
import { RuntimeCaller } from "../../src/services/runtime-caller.js";
import { SenderPolicy } from "../../src/services/sender-policy.js";
import { OpenWindow } from "../../src/services/open-window.js";
import { FakeCloseGuard } from "../fixtures/fake-close-guard.fixture.js";
import { FakeDisplayHost } from "../fixtures/fake-display-host.fixture.js";
import { FakeMainProcessLog } from "../fixtures/fake-main-process-log.fixture.js";
import { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import { FakeDeviceIdentity } from "../fixtures/fake-device-identity.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeRuntimeConnection } from "../fixtures/fake-runtime-connection.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";

@TestClass
export class LayoutKeeperTests {
  @TestMethod
  public async keepsItsWindowsLayoutForThisDeviceThroughTheRuntime(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection));
    const event = MainProcessStartFixture.trustedEvent("linux");

    const before = await LayoutKeeperTests.invokeAsync(electron, "desktop:readLayout", event);
    const written = await LayoutKeeperTests.invokeAsync(electron, "desktop:writeLayout", event, { version: 1 });
    const after = await LayoutKeeperTests.invokeAsync(electron, "desktop:readLayout", event);

    Assert.areEqual(JSON.stringify({ payload: null }), JSON.stringify(before));
    Assert.areEqual(JSON.stringify({ payload: null }), JSON.stringify(written));
    Assert.areEqual(JSON.stringify({ payload: { version: 1 } }), JSON.stringify(after));
    Assert.areEqual(JSON.stringify({ version: 1 }), JSON.stringify(connection.states.get(`writeWindowLayout:${FakeDeviceIdentity.ID}:main`)));
  }

  @TestMethod
  public async refusesALayoutFromAnUntrustedSenderOrOneThatIsNotAnObject(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection));
    const untrusted = { sender: { id: 1 }, senderFrame: null };
    const trusted = MainProcessStartFixture.trustedEvent("linux");

    const answers = [
      await LayoutKeeperTests.invokeAsync(electron, "desktop:readLayout", untrusted),
      await LayoutKeeperTests.invokeAsync(electron, "desktop:writeLayout", untrusted, { version: 1 }),
      await LayoutKeeperTests.invokeAsync(electron, "desktop:writeLayout", trusted, [1]),
      await LayoutKeeperTests.invokeAsync(electron, "desktop:writeLayout", untrusted, { version: 1 }, { version: 1 }),
      await LayoutKeeperTests.invokeAsync(electron, "desktop:writeLayout", trusted, { version: 1 }, [1]),
      await LayoutKeeperTests.invokeAsync(electron, "desktop:writeLayout", trusted, [1], { version: 1 })
    ];

    Assert.areEqual(
      JSON.stringify([
        { code: "Unauthorized", message: "Only Noldova Desktop Sample's own window may call the runtime." },
        { code: "Unauthorized", message: "Only Noldova Desktop Sample's own window may call the runtime." },
        { code: "InvalidMessage", message: "The layout must be a JSON object." },
        { code: "Unauthorized", message: "Only Noldova Desktop Sample's own window may call the runtime." },
        { code: "InvalidMessage", message: "The layout must be a JSON object." },
        { code: "InvalidMessage", message: "The layout must be a JSON object." }
      ]),
      JSON.stringify(answers.map(t => t["failure"])));
    Assert.isFalse(connection.calls.some(t => t.endsWith("Layout")));
  }

  @TestMethod
  public async answersThatItKeepsNoLayoutWhenTheDeviceHasNoIdentity(): Promise<void> {
    const device = new FakeDeviceIdentity();
    device.failure = new Error("The identity file is not JSON.");
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), new FakeElectron(), device, process);
    const event = MainProcessStartFixture.trustedEvent("linux");

    const read = await LayoutKeeperTests.invokeAsync(electron, "desktop:readLayout", event);
    const write = await LayoutKeeperTests.invokeAsync(electron, "desktop:writeLayout", event, { version: 1 });

    const failure = { code: "Unavailable", message: "This device has no identity, so the window's layout and Do not disturb are not kept." };
    Assert.areEqual(JSON.stringify([failure, failure]), JSON.stringify([read["failure"], write["failure"]]));
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "This device's identity").length);
  }

  @TestMethod
  public async answersALayoutTheRuntimeCannotKeepAsAFailureAndPassesOnDefects(): Promise<void> {
    const refused = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(new PreShellDataFoundException(new PreShellData("/data/old"))));
    const connection = new FakeRuntimeConnection();
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection));
    const event = MainProcessStartFixture.trustedEvent("linux");
    await Condition.waitAsync(() => connection.calls.length > 0);

    const unconnected = await LayoutKeeperTests.invokeAsync(refused, "desktop:writeLayout", event, { version: 1 });
    connection.isFailing = true;
    const busy = await LayoutKeeperTests.invokeAsync(electron, "desktop:readLayout", event);
    connection.rejection = new CallUnansweredException("desktop.writeWindowLayout");
    const late = await LayoutKeeperTests.invokeAsync(electron, "desktop:writeLayout", event, { version: 1 });
    connection.isClosed = true;
    connection.rejection = new ConnectionClosedException();
    const closed = await LayoutKeeperTests.invokeAsync(electron, "desktop:writeLayout", event, { version: 1 });
    connection.rejection = undefined;
    connection.deferred.set(ShellMethods.writeWindowLayout.text, () => Promise.reject(new TypeError("A defect.")));

    await Assert.throwsAsync(() => LayoutKeeperTests.invokeAsync(electron, "desktop:writeLayout", event, { version: 1 }), TypeError);
    Assert.areEqual(
      JSON.stringify([
        { code: "Disconnected", message: "Noldova Desktop Sample is not connected to its runtime." },
        { code: "Internal", message: "The database is busy." },
        { code: "Unavailable", message: "The runtime did not answer desktop.writeWindowLayout in time." },
        { code: "Disconnected", message: "The connection to the runtime is closed." }
      ]),
      JSON.stringify([unconnected["failure"], busy["failure"], late["failure"], closed["failure"]]));
  }

  @TestMethod
  public async readsTheLayoutOnlyOnceAWriteStillInFlightHasLanded(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection));
    const event = MainProcessStartFixture.trustedEvent("linux");
    const held = Promise.withResolvers<Response>();
    connection.deferred.set(ShellMethods.writeWindowLayout.text, () => held.promise);

    const written = LayoutKeeperTests.invokeAsync(electron, "desktop:writeLayout", event, { version: 2 });
    await Condition.waitAsync(() => connection.calls.includes(ShellMethods.writeWindowLayout.text));
    const read = LayoutKeeperTests.invokeAsync(electron, "desktop:readLayout", event);
    const first = await Promise.race([read.then(() => "read"), new Promise<string>(resolve => setImmediate(() => resolve("held")))]);
    connection.states.set(`writeWindowLayout:${FakeDeviceIdentity.ID}:main`, { version: 2 });
    held.resolve(Response.success("r", null));

    Assert.areEqual("held", first);
    Assert.areEqual(JSON.stringify({ payload: null }), JSON.stringify(await written));
    Assert.areEqual(JSON.stringify({ payload: { version: 2 } }), JSON.stringify(await read));
  }

  @TestMethod
  public async readsTheLayoutKeptBeforeAWriteThatFailedOrThrewAndLogsIt(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection), new FakeElectron(), new FakeDeviceIdentity(), process);
    const event = MainProcessStartFixture.trustedEvent("linux");
    await LayoutKeeperTests.invokeAsync(electron, "desktop:writeLayout", event, { version: 1 });
    connection.deferred.set(ShellMethods.writeWindowLayout.text, () => Promise.resolve(Response.failure("r", new Failure(FailureCode.Internal, "The database is busy."))));

    const refused = LayoutKeeperTests.invokeAsync(electron, "desktop:writeLayout", event, { version: 2 });
    const afterRefused = await LayoutKeeperTests.invokeAsync(electron, "desktop:readLayout", event);
    connection.deferred.set(ShellMethods.writeWindowLayout.text, () => Promise.reject(new TypeError("A defect.")));
    const thrown = Assert.throwsAsync(() => LayoutKeeperTests.invokeAsync(electron, "desktop:writeLayout", event, { version: 3 }), TypeError);
    const afterThrown = await LayoutKeeperTests.invokeAsync(electron, "desktop:readLayout", event);
    const again = await LayoutKeeperTests.invokeAsync(electron, "desktop:readLayout", event);

    Assert.areEqual(JSON.stringify({ code: "Internal", message: "The database is busy." }), JSON.stringify((await refused)["failure"]));
    await thrown;
    Assert.areEqual(JSON.stringify([{ payload: { version: 1 } }, { payload: { version: 1 } }, { payload: { version: 1 } }]), JSON.stringify([afterRefused, afterThrown, again]));
    Assert.areEqual(JSON.stringify([
      "The window's layout was read after its last write failed or went unanswered, so it may be the layout kept before that write: The database is busy.",
      "The window's layout was read after its last write failed or went unanswered, so it may be the layout kept before that write: TypeError: A defect."
    ]), JSON.stringify(MainProcessStartFixture.readErrors(process, "The window's layout")));
  }

  @TestMethod
  public async givesALayoutWriteFiveSecondsAndTheConnectionsAnswerGraceSoAWriteThatNeverAnswersHoldsAReadOnlyThatLong(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection), new FakeElectron(), new FakeDeviceIdentity(), process);
    const event = MainProcessStartFixture.trustedEvent("linux");
    connection.deferred.set(ShellMethods.writeWindowLayout.text, () => Promise.reject(new CallUnansweredException("desktop.writeWindowLayout")));

    const written = await LayoutKeeperTests.invokeAsync(electron, "desktop:writeLayout", event, { version: 1 });
    const read = await LayoutKeeperTests.invokeAsync(electron, "desktop:readLayout", event);

    Assert.areEqual(5000, connection.timeouts[connection.calls.lastIndexOf(ShellMethods.writeWindowLayout.text)]);
    Assert.areEqual(JSON.stringify({ code: "Unavailable", message: "The runtime did not answer desktop.writeWindowLayout in time." }), JSON.stringify(written["failure"]));
    Assert.areEqual(JSON.stringify({ payload: null }), JSON.stringify(read));
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "The window's layout was read after its last write failed or went unanswered").length);
  }

  @TestMethod
  @TestData("is saved", true, "5|4")
  @TestData("can't be saved", false, "4,5|")
  @TestData("the first window is forgotten", true, "|4")
  @TestData("the device isn't known", false, "4,5|")
  @TestData("the runtime isn't there", false, "4,5|")
  @TestData("the pages changed meanwhile", false, "4,5|")
  public async handsTabsOverInOneWriteOrNotAtAll(way: string, isTaken: boolean, expected: string): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.states.set(LayoutKeeperTests.nameOf("main"), LayoutKeeperTests.layoutOf("4", "5"));
    const keeper = LayoutKeeperTests.create(connection, way !== "the device isn't known");
    connection.isFailing = way === "can't be saved";
    if (way === "the first window is forgotten")
      await keeper.forgetAsync("main");
    if (way === "the runtime isn't there")
      connection.close();

    const isHandedOver = await keeper.handOverAsync(LayoutKeeperTests.handover(() => way !== "the pages changed meanwhile"));

    Assert.areEqual(isTaken, isHandedOver);
    Assert.areEqual(expected, ["main", "window-2"].map(t => LayoutKeeperTests.tabsOf(connection.states.get(LayoutKeeperTests.nameOf(t)))).join("|"));
    Assert.areEqual(isTaken || way === "can't be saved" ? 1 : 0, connection.calls.filter(t => t === ShellMethods.writeWindowLayouts.text).length);
  }

  @TestMethod
  @TestData(true, "4")
  @TestData(false, "")
  public async letsANewWindowReadItsLayoutOnlyOnceTheWriteIsDecided(isReady: boolean, expected: string): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const keeper = LayoutKeeperTests.create(connection);
    const ready = Promise.withResolvers<boolean>();

    const handing = keeper.handOverAsync({ ...LayoutKeeperTests.handover(), isReadyAsync: () => ready.promise });
    const reading = keeper.readAsync(MainProcessStartFixture.trustedEvent("linux", 2));
    ready.resolve(isReady);

    Assert.areEqual(isReady, await handing);
    const { payload } = await reading;
    Assert.areEqual(expected, LayoutKeeperTests.tabsOf(Object.isPlainObject(payload) ? JsonReader.fromValue(payload).toJson() : undefined));
  }

  @TestMethod
  public async looksAtThePagesOnlyOnceEveryEarlierWriteOfBothWindowsIsDone(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const keeper = LayoutKeeperTests.create(connection);
    const earlier = Promise.withResolvers<Response>();
    connection.deferred.set(ShellMethods.writeWindowLayout.text, () => earlier.promise);
    let isChanged = false;

    const writing = keeper.writeAsync(MainProcessStartFixture.trustedEvent("linux", 1), LayoutKeeperTests.layoutOf("4", "5"));
    const handing = keeper.handOverAsync(LayoutKeeperTests.handover(() => !isChanged));
    await Condition.waitAsync(() => connection.calls.includes(ShellMethods.writeWindowLayout.text));
    isChanged = true;
    earlier.resolve(Response.success("r", null));
    await writing;

    Assert.isFalse(await handing);
    Assert.isFalse(connection.calls.includes(ShellMethods.writeWindowLayouts.text));
  }

  @TestMethod
  @TestData("answered after all", true, "Disconnected Unavailable ok", 3)
  @TestData("refused, and the first try wasn't saved", false, "Disconnected Internal", 2)
  @TestData("refused, but the first try was saved", true, "Unavailable Internal", 2)
  @TestData("refused, and only the other window's layout is the same, as it was before", false, "Unavailable Internal", 2)
  @TestData("refused, and only the first window's layout is the same, as it was before", false, "Unavailable Internal", 2)
  @TestData("refused, and the first window's layout can't be read at once", true, "Unavailable Internal unread ok", 3)
  @TestData("refused, and the other window's layout can't be read at once", true, "Unavailable Internal unread ok", 3)
  @TestData("refused, the first window's layout can't be read at once, and only the other window's layout is the same", true, "Unavailable Internal unread ok", 3)
  @TestData("refused, the other window's layout can't be read at once, and only the first window's layout is the same", true, "Unavailable Internal unread ok", 3)
  @TestData("refused, the first window's layout can't be read at once, and the first try was saved", true, "Unavailable Internal unread Internal", 3)
  @TestData("refused, the other window's layout can't be read at once, and only the first window's layout is the same", false, "Unavailable Internal unread Internal", 3)
  public async asksAgainUntilTheRuntimeSaysWhichWindowHasTheTabs(way: string, isTaken: boolean, answers: string, writes: number): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const left = answers.split(" ");
    const answer = (): Promise<Response> => {
      const next = left.shift();
      const code = Object.values(FailureCode).find(t => t === next);
      return Promise.resolve(Object.isUndefined(code) ? Response.success("r", null) : Response.failure("r", new Failure(code, "Not now.")));
    };
    connection.deferred.set(ShellMethods.writeWindowLayouts.text, answer);
    const saved = way.endsWith("the first try was saved") ? [["4"], ["5"]] : way.includes("only the other window's") ? [["4"], ["4", "5"]] : way.includes("only the first window's") ? [[], ["5"]] : [[], ["4", "5"]];
    let reads = 0;
    connection.deferred.set(ShellMethods.readWindowLayout.text, () => {
      const tabs = saved[reads++ % 2] ?? [];
      if (left[0] === "unread" && reads % 2 === (way.includes("the first window's layout can't be read") ? 0 : 1)) {
        left.shift();
        return Promise.resolve(Response.failure("r", new Failure(FailureCode.Disconnected, "Not now.")));
      }
      return Promise.resolve(Response.success("r", { value: LayoutKeeperTests.layoutOf(...tabs) }));
    });
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      let isHandedOver: boolean | null = null;
      void LayoutKeeperTests.create(connection).handOverAsync(LayoutKeeperTests.handover()).then(t => {
        isHandedOver = t;
      });
      await Condition.waitAsync(() => {
        mock.timers.tick(500);
        return !Object.isNull(isHandedOver);
      });

      Assert.areEqual(isTaken, isHandedOver);
      Assert.areEqual(writes, connection.calls.filter(t => t === ShellMethods.writeWindowLayouts.text).length);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  public async pausesBeforeItAsksAgainAlsoWhileTheRuntimeRefusesToWriteAndToRead(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const countCalls = (method: string): number => connection.calls.filter(t => t === method).length;
    const refuse = (code: FailureCode) => (): Promise<Response> => Promise.resolve(Response.failure("r", new Failure(code, "Not now.")));
    connection.deferred.set(ShellMethods.writeWindowLayouts.text, refuse(FailureCode.Disconnected));
    connection.deferred.set(ShellMethods.readWindowLayout.text, refuse(FailureCode.BuildMismatch));
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      const handing = LayoutKeeperTests.create(connection).handOverAsync(LayoutKeeperTests.handover());
      await LayoutKeeperTests.settleAsync();
      connection.deferred.set(ShellMethods.writeWindowLayouts.text, refuse(FailureCode.BuildMismatch));
      for (const asked of [2, 3, 4]) {
        mock.timers.tick(500);
        await LayoutKeeperTests.settleAsync();
        Assert.areEqual(asked, countCalls(ShellMethods.writeWindowLayouts.text));
        Assert.areEqual(2 * (asked - 1), countCalls(ShellMethods.readWindowLayout.text));
      }
      connection.deferred.delete(ShellMethods.writeWindowLayouts.text);
      mock.timers.tick(500);

      Assert.isTrue(await handing);
    }
    finally {
      mock.timers.reset();
    }
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async savesTheNextLayoutAlsoAfterAWriteThatThrew(isHandover: boolean): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const keeper = LayoutKeeperTests.create(connection);
    const event = MainProcessStartFixture.trustedEvent("linux", 1);
    connection.deferred.set(ShellMethods.writeWindowLayout.text, () => Promise.reject(new TypeError("A defect.")));

    await Assert.throwsAsync(() => isHandover
      ? keeper.handOverAsync({ ...LayoutKeeperTests.handover(), isReadyAsync: () => Promise.reject(new TypeError("A defect.")) })
      : keeper.writeByDecisionAsync(event, Promise.resolve(true), LayoutKeeperTests.layoutOf("7"), LayoutKeeperTests.layoutOf("8")), TypeError);
    connection.deferred.delete(ShellMethods.writeWindowLayout.text);
    await keeper.writeAsync(event, LayoutKeeperTests.layoutOf("9"));

    Assert.areEqual("9", LayoutKeeperTests.tabsOf(connection.states.get(LayoutKeeperTests.nameOf("main"))));
  }

  @TestMethod
  @TestData("the pages leave before the write", true, "7|4")
  @TestData("the pages leave before the write", false, "8|")
  @TestData("the first window closes too", true, "|4")
  public async letsNoLayoutThatWaitsForTheDecisionHoldUpTheWriteThatDecides(way: string, isTaken: boolean, expected: string): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const keeper = LayoutKeeperTests.create(connection);
    const decided = Promise.withResolvers<boolean>();
    const event = MainProcessStartFixture.trustedEvent("linux", 1);

    const leaving = keeper.writeByDecisionAsync(event, decided.promise, LayoutKeeperTests.layoutOf("7"), LayoutKeeperTests.layoutOf("8"));
    const forgetting = way === "the first window closes too" ? keeper.forgetAsync("main") : Promise.resolve();
    decided.resolve(await keeper.handOverAsync(LayoutKeeperTests.handover(() => isTaken)));
    const read = way === "the first window closes too" ? null : await keeper.readAsync(event);
    await Promise.all([leaving, forgetting]);

    Assert.areEqual(expected, ["main", "window-2"].map(t => LayoutKeeperTests.tabsOf(connection.states.get(LayoutKeeperTests.nameOf(t)))).join("|"));
    Assert.areEqual(Object.isNull(read) ? "null" : JSON.stringify({ payload: LayoutKeeperTests.layoutOf(isTaken ? "7" : "8") }), JSON.stringify(read));
  }

  @TestMethod
  public async keepsWhatThePageAfterALeavingOneSavesAsTheNewest(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const keeper = LayoutKeeperTests.create(connection);
    const decided = Promise.withResolvers<boolean>();
    const event = MainProcessStartFixture.trustedEvent("linux", 1);

    const writes = [keeper.writeByDecisionAsync(event, decided.promise, LayoutKeeperTests.layoutOf("7"), LayoutKeeperTests.layoutOf("8")), keeper.writeAsync(event, LayoutKeeperTests.layoutOf("9"))];
    decided.resolve(true);
    await Promise.all(writes);

    Assert.areEqual("9", LayoutKeeperTests.tabsOf(connection.states.get(LayoutKeeperTests.nameOf("main"))));
  }

  @TestMethod
  @TestData("fails once, then lands", "", 2)
  @TestData("keeps failing", "The open tabs of a window couldn't be saved.", 2)
  @TestData("throws", "The open tabs of a window couldn't be saved.", 2)
  @TestData("lands", "", 1)
  public async putsTheNewestLayoutOnTheDiskBeforeAnUpdate(way: string, problems: string, writes: number): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const log: string[] = [];
    const keeper = LayoutKeeperTests.create(connection, true, log);
    const event = MainProcessStartFixture.trustedEvent("linux", 1);
    const failed = Response.failure("r", new Failure(FailureCode.Internal, "The disk is full."));
    await keeper.writeAsync(event, LayoutKeeperTests.layoutOf("6"));
    connection.deferred.set(ShellMethods.writeWindowLayout.text, () => Promise.resolve(failed));
    await keeper.writeAsync(event, LayoutKeeperTests.layoutOf("7"));
    if (way === "throws")
      connection.deferred.set(ShellMethods.writeWindowLayouts.text, () => Promise.reject(new TypeError("A defect.")));
    else if (way !== "lands")
      connection.deferred.set(ShellMethods.writeWindowLayouts.text, () => {
        if (way === "fails once, then lands")
          connection.deferred.delete(ShellMethods.writeWindowLayouts.text);
        return Promise.resolve(failed);
      });

    const told = await keeper.confirmAllAsync();

    Assert.areEqual(problems, told.join());
    Assert.areEqual(String.isNullOrEmpty(problems) ? "7" : "6", LayoutKeeperTests.tabsOf(connection.states.get(LayoutKeeperTests.nameOf("main"))));
    Assert.areEqual(writes, connection.calls.filter(t => t === ShellMethods.writeWindowLayouts.text).length);
    const logged = log.filter(t => t.startsWith("The layout of a window could not be saved before an update: ")).length;
    Assert.areEqual(String.isNullOrEmpty(problems) ? writes - 1 : writes, logged);
  }

  @TestMethod
  @TestData("nothing was written", "4,5|")
  @TestData("it is on the disk already", "7|")
  @TestData("the tabs were handed over", "5|4")
  @TestData("the window is forgotten", "|")
  @TestData("the device isn't known", "4,5|")
  public async writesNothingMoreBeforeAnUpdateWhen(way: string, expected: string): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.states.set(LayoutKeeperTests.nameOf("main"), LayoutKeeperTests.layoutOf("4", "5"));
    const keeper = LayoutKeeperTests.create(connection, way !== "the device isn't known");
    const event = MainProcessStartFixture.trustedEvent("linux", 1);
    if (way !== "nothing was written")
      await keeper.writeAsync(event, LayoutKeeperTests.layoutOf("7"));
    if (way === "it is on the disk already")
      await keeper.confirmAllAsync();
    else if (way === "the tabs were handed over")
      await keeper.handOverAsync(LayoutKeeperTests.handover());
    else if (way === "the window is forgotten")
      await keeper.forgetAsync("main");
    const before = connection.calls.length;

    const told = await keeper.confirmAllAsync();

    Assert.areEqual(0, told.length);
    Assert.areEqual(before, connection.calls.length);
    Assert.areEqual(expected, ["main", "window-2"].map(t => LayoutKeeperTests.tabsOf(connection.states.get(LayoutKeeperTests.nameOf(t)))).join("|"));
  }

  @TestMethod
  @TestData(true)
  @TestData(false)
  public async confirmsTheLayoutAPageReadAfterAFailedWriteNotTheOneThatFailed(isKept: boolean): Promise<void> {
    const connection = new FakeRuntimeConnection();
    if (isKept)
      connection.states.set(LayoutKeeperTests.nameOf("main"), LayoutKeeperTests.layoutOf("4"));
    const keeper = LayoutKeeperTests.create(connection);
    const event = MainProcessStartFixture.trustedEvent("linux", 1);
    connection.answers.set(ShellMethods.writeWindowLayout.text, Response.failure("r", new Failure(FailureCode.Internal, "The disk is full.")));
    await keeper.writeAsync(event, LayoutKeeperTests.layoutOf("7"));
    await keeper.readAsync(event);

    const told = await keeper.confirmAllAsync();

    Assert.areEqual(0, told.length);
    Assert.areEqual(isKept ? "4" : String.empty, LayoutKeeperTests.tabsOf(connection.states.get(LayoutKeeperTests.nameOf("main"))));
  }

  @TestMethod
  public async confirmsWhatWasDecidedForALeavingPageBeforeAnUpdate(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const keeper = LayoutKeeperTests.create(connection);
    const decided = Promise.withResolvers<boolean>();
    const event = MainProcessStartFixture.trustedEvent("linux", 1);
    const leaving = keeper.writeByDecisionAsync(event, decided.promise, LayoutKeeperTests.layoutOf("7"), LayoutKeeperTests.layoutOf("8"));

    const confirming = keeper.confirmAllAsync();
    decided.resolve(true);

    Assert.areEqual(0, (await confirming).length);
    await leaving;
    Assert.areEqual(1, connection.calls.filter(t => t === ShellMethods.writeWindowLayouts.text).length);
    Assert.areEqual("7", LayoutKeeperTests.tabsOf(connection.states.get(LayoutKeeperTests.nameOf("main"))));
  }

  @TestMethod
  @TestData("", "7,7,9")
  @TestData("The open tabs of a window couldn't be saved.", "7,7,9,9")
  public async confirmsALayoutThatComesWhileItConfirmsAnEarlierOne(problems: string, expected: string): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const keeper = LayoutKeeperTests.create(connection);
    const event = MainProcessStartFixture.trustedEvent("linux", 1);
    await keeper.writeAsync(event, LayoutKeeperTests.layoutOf("7"));
    const answer = Promise.withResolvers<Response>();
    const asked = Promise.withResolvers<undefined>();
    const busy = Response.failure("r", new Failure(FailureCode.Internal, "The database is busy."));
    connection.deferred.set(ShellMethods.writeWindowLayouts.text, () => {
      connection.deferred.delete(ShellMethods.writeWindowLayouts.text);
      asked.resolve(undefined);
      return answer.promise;
    });

    const confirming = keeper.confirmAllAsync();
    await asked.promise;
    const writing = keeper.writeAsync(event, LayoutKeeperTests.layoutOf("9"));
    connection.deferred.set(ShellMethods.writeWindowLayout.text, () => {
      if (!String.isNullOrEmpty(problems))
        connection.answers.set(ShellMethods.writeWindowLayouts.text, busy);
      return Promise.resolve(busy);
    });
    answer.resolve(busy);
    const told = await confirming;
    await writing;

    const confirmed = connection.payloads.filter((_t, index) => connection.calls[index] === ShellMethods.writeWindowLayouts.text)
      .map(t => LayoutKeeperTests.tabsOf(WindowStateWrites.fromJson(t).writes[0]?.value)).join();
    Assert.areEqual(problems, told.join());
    Assert.areEqual(expected, confirmed);
    Assert.areEqual(String.isNullOrEmpty(problems) ? "9" : "7", LayoutKeeperTests.tabsOf(connection.states.get(LayoutKeeperTests.nameOf("main"))));
  }

  private static handover(canStillMove: () => boolean = () => true): ILayoutHandover {
    return { giver: "main", rest: LayoutKeeperTests.layoutOf("5"), taker: "window-2", layout: LayoutKeeperTests.layoutOf("4"), isReadyAsync: () => Promise.resolve(true), canStillMove };
  }

  private static create(connection: FakeRuntimeConnection, isKnown: boolean = true, log: string[] = []): LayoutKeeper {
    const registry = new WindowRegistry(new SenderPolicy(MainProcessStartFixture.settings("linux").windowUrl));
    for (const [index, key] of ["main", "window-2"].entries())
      registry.add(index + 1, new OpenWindow(new FakeMainProcessWindow({}, index + 1), new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "linux", false, key));
    const device = new KnownDevice();
    if (isKnown)
      device.begin(Promise.resolve(FakeDeviceIdentity.ID), () => undefined);
    return new LayoutKeeper(registry, new RuntimeCaller(() => connection), device, t => log.push(t));
  }

  private static async settleAsync(): Promise<void> {
    for (let turn = 0; turn < 20; turn++)
      await new Promise(resolve => setImmediate(resolve));
  }

  private static nameOf(window: string): string {
    return `writeWindowLayout:${FakeDeviceIdentity.ID}:${window}`;
  }

  private static layoutOf(...tabs: readonly string[]): JsonObject {
    return { version: 3, middle: { tabs: [...tabs] } };
  }

  private static tabsOf(layout: JsonObject | undefined): string {
    return layout === undefined ? String.empty : JsonReader.fromValue(layout).readObject("middle").readStringArray("tabs").join(",");
  }

  private static async invokeAsync(electron: FakeElectron, channel: string, event: IIpcEvent, ...values: unknown[]): Promise<JsonObject> {
    return JsonReader.fromValue(await electron.ipcMain.invoke(channel, event, ...values)).toJson();
  }
}
