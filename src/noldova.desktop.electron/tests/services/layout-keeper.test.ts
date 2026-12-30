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
import { Failure, FailureCode, PreShellData, Response, ShellMethods } from "@noldova/desktop.protocol";
import { CallUnansweredException, ConnectionClosedException, PreShellDataFoundException } from "@noldova/desktop.runtime";
import type { IIpcEvent } from "@noldova/desktop.electron";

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
  @TestData("as the crash left them", "5", "4", "5")
  @TestData("the first window saved its layout again", "4,5,6", "4", "4,5,6")
  @TestData("the note can't be read", "4,5", "4", "4,5")
  @TestData("the other window's layout can't be read", "4,5", "", "4,5")
  public async leavesTabsThatTwoLayoutsHoldAfterACrashToTheWindowThatTookThem(way: string, first: string, second: string, kept: string): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const [main, other] = [LayoutKeeperTests.nameOf("main"), LayoutKeeperTests.nameOf("window-2")];
    connection.states.set(main, LayoutKeeperTests.layoutOf("4", "5"));
    await LayoutKeeperTests.create(connection).seedAsync("window-2", LayoutKeeperTests.layoutOf("4"), { window: "main", rest: LayoutKeeperTests.layoutOf("5"), decision: Promise.resolve(true) });
    const left = connection.states.get(other);
    if (way === "the first window saved its layout again")
      connection.states.set(main, LayoutKeeperTests.layoutOf("4", "5", "6"));
    else if (way === "the note can't be read")
      connection.states.set(other, { ...LayoutKeeperTests.layoutOf("4"), handovers: "main" });
    else if (way === "the other window's layout can't be read")
      connection.deferred.set(ShellMethods.readWindowLayout.text, () => Promise.resolve(JSON.stringify(connection.payloads.at(-1)).includes("window-2")
        ? Response.failure("r", new Failure(FailureCode.Internal, "The database is busy.")) : Response.success("r", { value: connection.states.get(main) ?? null })));

    const keeper = LayoutKeeperTests.create(connection);
    const read = [await keeper.readAsync(MainProcessStartFixture.trustedEvent("linux", 1)), await keeper.readAsync(MainProcessStartFixture.trustedEvent("linux", 2))];

    Assert.isTrue(Object.hasOwn(left ?? {}, "handovers"));
    Assert.areEqual([first, second].join("|"), read.map(t => LayoutKeeperTests.tabsOf(Object.isPlainObject(t["payload"]) ? JsonReader.fromValue(t["payload"]).toJson() : undefined)).join("|"));
    Assert.isFalse(JSON.stringify(read).includes("handovers"));
    Assert.areEqual(kept, LayoutKeeperTests.tabsOf(connection.states.get(main)));
  }

  @TestMethod
  @TestData("stays", "7")
  @TestData("is forgotten", "")
  @TestData("stays without the window the tabs came from", "7")
  public async putsALayoutBackThatWasSavedForAMoveThatIsThenRefused(way: string, expected: string): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const other = LayoutKeeperTests.nameOf("window-2");
    connection.states.set(other, LayoutKeeperTests.layoutOf("7"));
    const keeper = LayoutKeeperTests.create(connection);
    const decided = Promise.withResolvers<boolean>();

    const isSeeded = await keeper.seedAsync("window-2", LayoutKeeperTests.layoutOf("4"), { window: "main", rest: LayoutKeeperTests.layoutOf(), decision: decided.promise });
    const seeded = LayoutKeeperTests.tabsOf(connection.states.get(other));
    const forgetting = way === "stays" ? Promise.resolve() : keeper.forgetAsync(way === "is forgotten" ? "window-2" : "main");
    const written = connection.calls.length;
    decided.resolve(false);
    await forgetting;
    await keeper.readAsync(MainProcessStartFixture.trustedEvent("linux", 2));

    Assert.areEqual("true,4", [isSeeded, seeded].join(","));
    Assert.areEqual(way !== "is forgotten", connection.calls.slice(written).includes(ShellMethods.writeWindowLayout.text));
    Assert.areEqual(expected, LayoutKeeperTests.tabsOf(connection.states.get(other)));
  }

  @TestMethod
  @TestData("the device isn't known", "false,")
  @TestData("the layouts can't be read", "false,")
  @TestData("the last tabs are still in both", "false,4")
  public async handsNothingOverWhenItCantTellWhatIsKept(way: string, expected: string): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const keeper = LayoutKeeperTests.create(connection, way !== "the device isn't known");
    const giver = { window: "main", rest: LayoutKeeperTests.layoutOf(), decision: Promise.resolve(way === "the last tabs are still in both") };
    if (way === "the last tabs are still in both")
      await keeper.seedAsync("window-2", LayoutKeeperTests.layoutOf("4"), giver);
    connection.isFailing = way === "the layouts can't be read";

    const isSeeded = await keeper.seedAsync("window-2", LayoutKeeperTests.layoutOf("4", "5"), giver);

    Assert.areEqual(expected, [isSeeded, LayoutKeeperTests.tabsOf(connection.states.get(LayoutKeeperTests.nameOf("window-2")))].join(","));
  }

  private static create(connection: FakeRuntimeConnection, isKnown: boolean = true): LayoutKeeper {
    const registry = new WindowRegistry(new SenderPolicy(MainProcessStartFixture.settings("linux").windowUrl));
    for (const [index, key] of ["main", "window-2"].entries())
      registry.add(index + 1, new OpenWindow(new FakeMainProcessWindow({}, index + 1), new FakeDisplayHost(), new FakeMainProcessLog(), new FakeCloseGuard(), "linux", false, key));
    const device = new KnownDevice();
    if (isKnown)
      device.begin(Promise.resolve(FakeDeviceIdentity.ID), () => undefined);
    return new LayoutKeeper(registry, new RuntimeCaller(() => connection), device, () => undefined);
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
