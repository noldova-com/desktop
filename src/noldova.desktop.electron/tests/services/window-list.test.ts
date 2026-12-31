/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { mock } from "node:test";
import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { JsonException, type JsonObject, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { Event, Failure, FailureCode, Response, ShellEvents, WindowStateValue } from "@noldova/desktop.protocol";
import { FolderCreation } from "@noldova/desktop.runtime";
import type { IIpcEvent } from "@noldova/desktop.electron";

import { WindowList } from "../../src/services/window-list.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { FakeDeviceFileStore } from "../fixtures/fake-device-file-store.fixture.js";
import { FakeDeviceFiles } from "../fixtures/fake-device-files.fixture.js";
import { FakeDeviceIdentity } from "../fixtures/fake-device-identity.fixture.js";
import { FakeDockHost } from "../fixtures/fake-dock-host.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import type { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";
import { FakeRuntimeConnection } from "../fixtures/fake-runtime-connection.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { PreloadArgumentFixture } from "../fixtures/preload-argument.fixture.js";

class SentCloseRequest {
  public readonly window: number;
  public readonly requestId: string;
  public readonly kind: string;

  public constructor(window: number, requestId: string, kind: string) {
    this.window = window;
    this.requestId = requestId;
    this.kind = kind;
  }
}

@TestClass
export class WindowListTests {
  private static readonly KEY: string = "window-0f1e2d3c-4b5a-4968-8776-655443322110";

  @TestMethod
  public async opensANewWindowShiftedFromTheOneItRunsInWithItsOwnKeyAndAnEmptyLayout(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const files = new FakeDeviceFiles();
    const electron = await WindowListTests.startAsync("linux", new FakeRuntimeLauncher(connection), undefined, undefined, undefined, files);
    await WindowListTests.invokeAsync(electron, "desktop:writeLayout", WindowListTests.event(1), { version: 1 });

    const refused = electron.ipcMain.invoke("desktop:windowAction", { sender: { id: 1 }, senderFrame: null }, "NewWindow");
    const opened = electron.ipcMain.invoke("desktop:windowAction", WindowListTests.event(1), "NewWindow");
    await Condition.waitAsync(() => WindowListTests.keys(files).length === 2);
    const [, key] = WindowListTests.keys(files);
    const layout = await WindowListTests.invokeAsync(electron, "desktop:readLayout", WindowListTests.event(2));
    await WindowListTests.invokeAsync(electron, "desktop:writeLayout", WindowListTests.event(2), { version: 2 });

    Assert.areEqual(JSON.stringify([false, true, 2]), JSON.stringify([refused, opened, electron.windows.length]));
    Assert.areEqual("100,80,1280,800|132,112,1280,800", electron.windows.map(t => WindowListTests.boundsOf(t)).join("|"));
    Assert.isTrue(/^window-[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/.test(key ?? String.empty), String(key));
    Assert.areEqual(JSON.stringify({ payload: null }), JSON.stringify(layout));
    Assert.areEqual(JSON.stringify([{ version: 1 }, { version: 2 }]),
      JSON.stringify(["main", key].map(t => connection.states.get(`writeWindowLayout:${FakeDeviceIdentity.ID}:${String(t)}`))));
  }

  @TestMethod
  @TestData("is saved", true, "main,window-2", 1)
  @TestData("could not be saved at first", true, "main,window-2", 2)
  @TestData("can't be saved", false, "", 2)
  @TestData("has left the list", false, "main", 2)
  @TestData("is of an app that keeps none", true, "", 0)
  public async saysThatAWindowIsListedOnlyOnceTheFileHoldsIt(way: string, isSaved: boolean, expected: string, writes: number): Promise<void> {
    const store = new FakeDeviceFileStore();
    const list = new WindowList(store, () => undefined, way !== "is of an app that keeps none");
    if (way.startsWith("could not") || way.startsWith("can't"))
      store.writeFailure = new Error("The disk is full.");
    list.add("window-2");
    await setImmediate();
    if (way.startsWith("could not"))
      store.writeFailure = undefined;
    if (way === "has left the list")
      list.remove("window-2");

    Assert.areEqual(isSaved, await list.isSavedAsync("window-2"));
    Assert.areEqual(expected, WindowListTests.keysIn(store).join(","));
    Assert.areEqual(writes, store.writes.length);
  }

  @TestMethod
  public async opensEveryListedWindowAtStartWithItsOwnBoundsAndLayout(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const files = new FakeDeviceFiles();
    files.windowList.kept = { windows: [WindowListTests.KEY, "../other", 5, "main", WindowListTests.KEY] };
    files.create("/devices", `window-state-${WindowListTests.KEY}.json`).kept = { x: 300, y: 200, width: 1000, height: 700, maximized: false };
    files.windowState.kept = { x: 50, y: 40, width: 900, height: 600, maximized: false };
    connection.states.set(`writeWindowLayout:${FakeDeviceIdentity.ID}:${WindowListTests.KEY}`, { version: 3 });
    const electron = await WindowListTests.startAsync("linux", new FakeRuntimeLauncher(connection), undefined, undefined, undefined, files);
    await Condition.waitAsync(() => electron.windows.length === 2);

    const layouts = [await WindowListTests.invokeAsync(electron, "desktop:readLayout", WindowListTests.event(1)),
      await WindowListTests.invokeAsync(electron, "desktop:readLayout", WindowListTests.event(2))];

    Assert.areEqual("300,200,1000,700|50,40,900,600", electron.windows.map(t => WindowListTests.boundsOf(t)).join("|"));
    Assert.areEqual(JSON.stringify([{ payload: { version: 3 } }, { payload: null }]), JSON.stringify(layouts));
    Assert.areEqual(JSON.stringify([WindowListTests.KEY, "main"]), JSON.stringify(WindowListTests.keys(files)));
  }

  @TestMethod
  public async opensOneWindowAndLogsWhenTheListIsDamaged(): Promise<void> {
    const files = new FakeDeviceFiles();
    files.windowList.readFailure = new JsonException("Damaged", "$");
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await WindowListTests.startAsync("linux", new FakeRuntimeLauncher(), new FakeElectron(), new FakeDeviceIdentity(), process, files);
    await Condition.waitAsync(() => WindowListTests.keys(files).length === 1);

    Assert.areEqual(1, electron.windows.length);
    Assert.areEqual(JSON.stringify(["main"]), JSON.stringify(WindowListTests.keys(files)));
    Assert.areEqual(JSON.stringify(["The list of the windows open at the last quit could not be read, so one window opens: JsonException: $: Damaged"]),
      JSON.stringify(MainProcessStartFixture.readErrors(process, "The list of the windows")));
  }

  @TestMethod
  public async neverWritesOverAListItCannotReadNowAndReportsNoWindowsFromIt(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const files = new FakeDeviceFiles();
    files.windowList.kept = { windows: [WindowListTests.KEY, "main"] };
    files.windowList.readFailure = new Error("EIO: i/o error");
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await WindowListTests.startAsync("linux", new FakeRuntimeLauncher(connection), new FakeElectron(), new FakeDeviceIdentity(), process, files);
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(process, "The list of the open windows could not be kept").length > 0 && connection.calls.includes("desktop.launcherEntries"));
    const unread = [electron.windows.length, files.windowList.writes.length, connection.calls.includes("desktop.windowKeys")];

    files.windowList.readFailure = undefined;
    electron.ipcMain.invoke("desktop:windowAction", WindowListTests.event(1), "NewWindow");
    await Condition.waitAsync(() => WindowListTests.keys(files).length === 3);

    Assert.areEqual(JSON.stringify([1, 0, false]), JSON.stringify(unread));
    Assert.areEqual(JSON.stringify([WindowListTests.KEY, "main"]), JSON.stringify(WindowListTests.keys(files).slice(0, 2)));
  }

  @TestMethod
  @TestData("before the read", "window-c")
  @TestData("during the read", "window-c")
  @TestData("and opened again", "window-c,main")
  public async leavesOutAWindowClosedWhileTheListCouldNotBeRead(when: string, expected: string): Promise<void> {
    const store = new FakeDeviceFileStore();
    const saved = { windows: ["main", WindowListTests.KEY] };
    store.kept = saved;
    store.readFailure = new Error("EIO: i/o error");
    const list = new WindowList(store, () => undefined, true);
    await list.readAsync();
    list.add("window-c");
    await list.isSavedAsync("window-c");
    store.readFailure = undefined;
    const held = Promise.withResolvers<JsonObject | null>();

    if (when === "during the read") {
      store.heldReads.push(held.promise);
      list.focus("main");
      await setImmediate();
      list.focus("window-c");
    }
    list.remove("main");
    if (when === "and opened again")
      list.add("main");
    held.resolve(saved);

    Assert.isTrue(await list.isSavedAsync("window-c"));
    Assert.areEqual(`${WindowListTests.KEY},${expected}`, WindowListTests.keysIn(store).join(","));
  }

  @TestMethod
  public async keepsTheWindowsInTheOrderTheyWereFocusedAndBringsTheOneFocusedLastForwardOnMacOS(): Promise<void> {
    const files = new FakeDeviceFiles();
    const electron = await WindowListTests.startAsync("darwin", new FakeRuntimeLauncher(), undefined, undefined, new FakeMainProcessEnvironment("darwin"), files);
    await WindowListTests.openSecondAsync(electron, files, "darwin");
    const [first, second] = electron.windows;
    Assert.isDefined(first);
    Assert.isDefined(second);
    await MainProcessStartFixture.showAsync(electron, "darwin", first);
    await MainProcessStartFixture.showAsync(electron, "darwin", second);

    second.gainFocus();
    first.gainFocus();
    await Condition.waitAsync(() => WindowListTests.keys(files)[1] === "main");
    first.calls.length = 0;
    second.calls.length = 0;
    electron.app.emit("second-instance", {}, [], String.empty);

    Assert.areEqual("main", WindowListTests.keys(files).at(-1));
    Assert.isTrue(first.calls.includes("focus"), first.calls.join(","));
    Assert.isFalse(second.calls.includes("focus"), second.calls.join(","));
  }

  @TestMethod
  public async forgetsAWindowClosedWhileOthersStayOpenAndKeepsTheLastOneToBringBack(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const files = new FakeDeviceFiles();
    const electron = await WindowListTests.startAsync("darwin", new FakeRuntimeLauncher(connection), new FakeElectron(), new FakeDeviceIdentity(),
      new FakeMainProcessEnvironment("darwin"), files);
    const key = await WindowListTests.openSecondAsync(electron, files, "darwin");
    const [first, second] = electron.windows;
    Assert.isDefined(first);
    Assert.isDefined(second);
    await WindowListTests.invokeAsync(electron, "desktop:writeLayout", MainProcessStartFixture.trustedEvent("darwin", 2), { version: 2 });

    await WindowListTests.closeAsync(electron, "darwin", second);
    await Condition.waitAsync(() => connection.calls.includes("desktop.forgetWindowState"));
    await WindowListTests.closeAsync(electron, "darwin", first);
    electron.app.emit("activate");
    await Condition.waitAsync(() => electron.windows.length === 3);

    Assert.areEqual(JSON.stringify(["main"]), JSON.stringify(WindowListTests.keys(files)));
    Assert.isFalse(connection.states.has(`writeWindowLayout:${FakeDeviceIdentity.ID}:${key}`));
    Assert.areEqual(1, files.windowStates.get(`window-state-${key}.json`)?.deletes);
    Assert.areEqual(1, connection.calls.filter(t => t === "desktop.forgetWindowState").length);
  }

  @TestMethod
  @TestData("no document", { middle: { tabs: [] }, docks: { Left: { root: { tabs: [{ view: "notes.list" }] } } } }, false)
  @TestData("a document", { middle: { children: [{ tabs: [] }, { tabs: [{ document: "notes.note", instance: "1" }] }] }, docks: {} }, true)
  @TestData("a document in a dock", { middle: { tabs: [] }, docks: { Right: { root: { tabs: [{ document: "notes.note", instance: "1" }] } } } }, true)
  @TestData("a layout it can't tell", { version: 1 }, true)
  public async forgetsTheLastWindowOnceANewOneOpensOnlyWhenItClosedWithoutADocument(_name: string, layout: JsonObject, isKept: boolean): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const files = new FakeDeviceFiles();
    const electron = new FakeElectron();
    const dock = new FakeDockHost();
    electron.app.dock = dock;
    await WindowListTests.startAsync("darwin", new FakeRuntimeLauncher(connection), electron, new FakeDeviceIdentity(), new FakeMainProcessEnvironment("darwin"), files);
    const [first] = electron.windows;
    Assert.isDefined(first);
    await WindowListTests.invokeAsync(electron, "desktop:writeLayout", MainProcessStartFixture.trustedEvent("darwin", 1), layout);
    await WindowListTests.closeAsync(electron, "darwin", first);
    const closed = WindowListTests.keys(files);

    await WindowListTests.openFromDockAsync(electron, dock, files, isKept);
    if (!isKept)
      await Condition.waitAsync(() => connection.calls.includes("desktop.forgetWindowState"));

    Assert.areEqual(JSON.stringify(["main"]), JSON.stringify(closed));
    Assert.areEqual(isKept, WindowListTests.keys(files).includes("main"));
    Assert.areEqual(isKept, connection.states.has(`writeWindowLayout:${FakeDeviceIdentity.ID}:main`));
  }

  @TestMethod
  @TestData("no document", { middle: { tabs: [] }, docks: {} }, false)
  @TestData("nothing saved", null, false)
  @TestData("a document", { middle: { tabs: [{ document: "notes.note", instance: "1" }] }, docks: {} }, true)
  public async forgetsTheLastWindowThatClosedAsItWasReadAtTheStartOnlyWhenItHadNoDocument(_name: string, layout: JsonObject | null, isKept: boolean): Promise<void> {
    const connection = new FakeRuntimeConnection();
    if (!Object.isNull(layout))
      connection.states.set(`writeWindowLayout:${FakeDeviceIdentity.ID}:main`, layout);
    const files = new FakeDeviceFiles();
    const electron = new FakeElectron();
    const dock = new FakeDockHost();
    electron.app.dock = dock;
    await WindowListTests.startAsync("darwin", new FakeRuntimeLauncher(connection), electron, new FakeDeviceIdentity(), new FakeMainProcessEnvironment("darwin"), files);
    const [first] = electron.windows;
    Assert.isDefined(first);
    const read = await WindowListTests.invokeAsync(electron, "desktop:readLayout", MainProcessStartFixture.trustedEvent("darwin", 1));
    await WindowListTests.closeAsync(electron, "darwin", first);

    await WindowListTests.openFromDockAsync(electron, dock, files, isKept);

    Assert.areEqual(JSON.stringify({ payload: layout }), JSON.stringify(read));
    Assert.areEqual(isKept, WindowListTests.keys(files).includes("main"));
  }

  @TestMethod
  public async keepsTheLastWindowWhoseDocumentWasWrittenWhileAnOlderLayoutWasStillRead(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const files = new FakeDeviceFiles();
    const electron = new FakeElectron();
    const dock = new FakeDockHost();
    electron.app.dock = dock;
    await WindowListTests.startAsync("darwin", new FakeRuntimeLauncher(connection), electron, new FakeDeviceIdentity(), new FakeMainProcessEnvironment("darwin"), files);
    const [first] = electron.windows;
    Assert.isDefined(first);
    const held = Promise.withResolvers<Response>();
    connection.deferred.set("desktop.readWindowLayout", () => held.promise);
    const read = WindowListTests.invokeAsync(electron, "desktop:readLayout", MainProcessStartFixture.trustedEvent("darwin", 1));
    await Condition.waitAsync(() => connection.calls.includes("desktop.readWindowLayout"));
    await WindowListTests.invokeAsync(electron, "desktop:writeLayout", MainProcessStartFixture.trustedEvent("darwin", 1),
      { middle: { tabs: [{ document: "notes.note", instance: "1" }] }, docks: {} });
    held.resolve(Response.success("r", new WindowStateValue({ middle: { tabs: [] }, docks: {} }).toJson()));
    await read;
    await WindowListTests.closeAsync(electron, "darwin", first);

    await WindowListTests.openFromDockAsync(electron, dock, files, true);

    Assert.isTrue(WindowListTests.keys(files).includes("main"));
  }

  @TestMethod
  public async bringsBackTheWindowClosedWithoutADocumentWhenTheAppIsOpenedAgain(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const files = new FakeDeviceFiles();
    const electron = await WindowListTests.startAsync("darwin", new FakeRuntimeLauncher(connection), new FakeElectron(), new FakeDeviceIdentity(),
      new FakeMainProcessEnvironment("darwin"), files);
    const [first] = electron.windows;
    Assert.isDefined(first);
    await WindowListTests.invokeAsync(electron, "desktop:writeLayout", MainProcessStartFixture.trustedEvent("darwin", 1), { middle: { tabs: [] }, docks: {} });

    await WindowListTests.closeAsync(electron, "darwin", first);
    electron.app.emit("activate");
    await Condition.waitAsync(() => electron.windows.length === 2);

    Assert.areEqual(JSON.stringify(["main"]), JSON.stringify(WindowListTests.keys(files)));
    Assert.isFalse(connection.calls.includes("desktop.forgetWindowState"));
  }

  @TestMethod
  public async sendsEachWindowsKeyWithItsRequestsAndSaysWhichClosedWindowItForgot(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.answers.set("notes.list", Response.success("r", null));
    const files = new FakeDeviceFiles();
    const electron = await WindowListTests.startAsync("darwin", new FakeRuntimeLauncher(connection), new FakeElectron(), new FakeDeviceIdentity(),
      new FakeMainProcessEnvironment("darwin"), files);
    const key = await WindowListTests.openSecondAsync(electron, files, "darwin");
    const [first, second] = electron.windows;
    Assert.isDefined(first);
    Assert.isDefined(second);

    await WindowListTests.requestAsync(electron, MainProcessStartFixture.trustedEvent("darwin", 2), "notes.list");
    await WindowListTests.requestAsync(electron, MainProcessStartFixture.trustedEvent("darwin", 1), "notes.list");
    await WindowListTests.closeAsync(electron, "darwin", second);
    await WindowListTests.closeAsync(electron, "darwin", first);
    await Condition.waitAsync(() => connection.calls.filter(t => t === "desktop.windowClosed").length === 2);

    Assert.areEqual(`2 ${key}|1 main`, WindowListTests.sentFor(connection, "notes.list").join("|"));
    Assert.areEqual(JSON.stringify([{ window: 2, windowKey: key, isForgotten: true }, { window: 1, windowKey: "main" }]),
      JSON.stringify(connection.calls.flatMap((t, index) => t === "desktop.windowClosed" ? [connection.payloads[index]] : [])));
  }

  @TestMethod
  public async tellsEachRuntimeItConnectsToTheKeysOfTheWindowsItBringsBackWithoutOneForgottenWhileDisconnected(): Promise<void> {
    const first = new FakeRuntimeConnection();
    const second = new FakeRuntimeConnection();
    const reconnection = Promise.withResolvers<FakeRuntimeConnection>();
    const launcher = new FakeRuntimeLauncher(first, reconnection.promise);
    const files = new FakeDeviceFiles();
    const electron = await WindowListTests.startAsync("darwin", launcher, new FakeElectron(), new FakeDeviceIdentity(), new FakeMainProcessEnvironment("darwin"), files);
    const key = await WindowListTests.openSecondAsync(electron, files, "darwin");
    const third = await WindowListTests.openThirdAsync(electron, files, "darwin");
    const closing = electron.windows[1];
    Assert.isDefined(closing);

    launcher.listener?.onDisconnected(null);
    await WindowListTests.closeAsync(electron, "darwin", closing);
    reconnection.resolve(second);
    await Condition.waitAsync(() => second.calls.includes("desktop.windowKeys"));

    Assert.areEqual(JSON.stringify([{ keys: ["main"] }]), JSON.stringify(WindowListTests.payloadsOf(first, "desktop.windowKeys")));
    Assert.areEqual(JSON.stringify([["main", third]]), JSON.stringify(WindowListTests.payloadsOf(second, "desktop.windowKeys").map(t => JsonReader.fromValue(t).readStringArray("keys").toSorted())));
    Assert.isFalse(WindowListTests.keys(files).includes(key));
  }

  @TestMethod
  public async logsKeysTheRuntimeRefusedButNotKeysLostWithTheConnection(): Promise<void> {
    const refused = new FakeRuntimeConnection();
    refused.answers.set("desktop.windowKeys", Response.failure("r", new Failure(FailureCode.Internal, "The database is busy.")));
    const lost = new FakeRuntimeConnection();
    lost.answers.set("desktop.windowKeys", Response.failure("r", new Failure(FailureCode.Disconnected, "The runtime is gone.")));
    const refusing = new FakeMainProcessEnvironment("linux");
    const losing = new FakeMainProcessEnvironment("linux");

    await WindowListTests.startAsync("linux", new FakeRuntimeLauncher(refused), new FakeElectron(), new FakeDeviceIdentity(), refusing);
    await WindowListTests.startAsync("linux", new FakeRuntimeLauncher(lost), new FakeElectron(), new FakeDeviceIdentity(), losing);
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(refusing, "The runtime was not told the window keys").length === 1);
    await setImmediate();

    Assert.areEqual(
      "The runtime was not told the window keys, so they are sent again when it next connects: The database is busy.",
      MainProcessStartFixture.readErrors(refusing, "The runtime was not told the window keys").join("|"));
    Assert.isTrue(lost.calls.includes("desktop.windowKeys"));
    Assert.areEqual(0, MainProcessStartFixture.readErrors(losing, "The runtime was not told the window keys").length);
  }

  @TestMethod
  public async logsThatTheSessionsOfForgottenWindowsCouldNotBeDroppedWhenTheProfilesCannotBeListed(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-window-list-");
    try {
      await writeFile(join(folder, "Partitions"), String.empty);
      const electron = new FakeElectron();
      electron.app.sessionData = folder;
      const process = new FakeMainProcessEnvironment("linux");

      await WindowListTests.startAsync("linux", new FakeRuntimeLauncher(), electron, new FakeDeviceIdentity(), process);
      await Condition.waitAsync(() => MainProcessStartFixture.readErrors(process, "A web view session of ").length > 0);

      const [line] = MainProcessStartFixture.readErrors(process, "A web view session of ");
      Assert.isTrue(line?.includes("could not be written or dropped: Error: ENOTDIR") === true, String(line));
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async givesEachWindowTheSameKeyAgainAfterARestart(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    connection.answers.set("notes.list", Response.success("r", null));
    const files = new FakeDeviceFiles();
    const electron = await WindowListTests.startAsync("linux", new FakeRuntimeLauncher(connection), undefined, undefined, undefined, files);
    const key = await WindowListTests.openSecondAsync(electron, files);
    await WindowListTests.invokeAsync(electron, "desktop:writeLayout", WindowListTests.event(2), { version: 2 });
    await WindowListTests.requestAsync(electron, WindowListTests.event(1), "notes.list");
    await WindowListTests.requestAsync(electron, WindowListTests.event(2), "notes.list");
    const before = WindowListTests.sentFor(connection, "notes.list");

    const restarted = await WindowListTests.startAsync("linux", new FakeRuntimeLauncher(connection), undefined, undefined, undefined, files);
    await Condition.waitAsync(() => restarted.windows.length === 2);
    const start = connection.calls.length;
    const sent: string[] = [];
    for (const window of restarted.windows) {
      const event = WindowListTests.event(window.webContents.id);
      const layout = await WindowListTests.invokeAsync(restarted, "desktop:readLayout", event);
      await WindowListTests.requestAsync(restarted, event, "notes.list");
      const page = PreloadArgumentFixture.read(window.options.webPreferences?.additionalArguments).readString("windowKey");
      sent.push(`${JSON.stringify(layout)} ${String(connection.windowKeys.at(-1))} ${page}`);
    }

    Assert.areEqual(`1 main|2 ${key}`, before.join("|"));
    Assert.areEqual(JSON.stringify([`{"payload":{"version":2}} ${key} ${key}`, "{\"payload\":null} main main"].toSorted()), JSON.stringify(sent.toSorted()));
    Assert.areEqual(2, connection.calls.slice(start).filter(t => t === "notes.list").length);
  }

  @TestMethod
  public async forgetsAClosedWindowOnlyAfterTheLayoutWriteItSentBeforeClosing(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const files = new FakeDeviceFiles();
    const electron = await WindowListTests.startAsync("linux", new FakeRuntimeLauncher(connection), undefined, undefined, undefined, files);
    await WindowListTests.openSecondAsync(electron, files);
    const [, second] = electron.windows;
    Assert.isDefined(second);
    const held = Promise.withResolvers<Response>();
    connection.deferred.set("desktop.writeWindowLayout", () => held.promise);

    const written = WindowListTests.invokeAsync(electron, "desktop:writeLayout", WindowListTests.event(2), { version: 2 });
    await WindowListTests.closeAsync(electron, "linux", second);
    await setImmediate();
    const forgottenWhileWriting = connection.calls.includes("desktop.forgetWindowState");
    held.resolve(Response.success("r", null));
    await written;
    await Condition.waitAsync(() => connection.calls.includes("desktop.forgetWindowState"));

    Assert.isFalse(forgottenWhileWriting);
    Assert.isTrue(connection.calls.lastIndexOf("desktop.writeWindowLayout") < connection.calls.indexOf("desktop.forgetWindowState"), connection.calls.join(","));
  }

  @TestMethod
  public async logsAClosedWindowsStateItCouldNotForget(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const files = new FakeDeviceFiles();
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await WindowListTests.startAsync("linux", new FakeRuntimeLauncher(connection), new FakeElectron(), new FakeDeviceIdentity(), process, files);
    const key = await WindowListTests.openSecondAsync(electron, files);
    const [, second] = electron.windows;
    Assert.isDefined(second);
    const local = files.windowStates.get(`window-state-${key}.json`);
    Assert.isDefined(local);
    local.deleteFailure = new Error("The file is in use.");
    connection.isFailing = true;

    await WindowListTests.closeAsync(electron, "linux", second);
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(process, "The bounds and layout of a window").length === 2);

    Assert.areEqual(JSON.stringify([
      "The bounds and layout of a window that closed could not be forgotten: Error: The file is in use.",
      "The bounds and layout of a window that closed could not be forgotten: The database is busy."
    ]), JSON.stringify(MainProcessStartFixture.readErrors(process, "The bounds and layout of a window").toSorted()));
  }

  @TestMethod
  public async logsThatAClosedWindowsStateIsNotForgottenWhenTheDeviceHasNoIdentity(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const files = new FakeDeviceFiles();
    const device = new FakeDeviceIdentity();
    device.failure = new Error("The identity file is not JSON.");
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await WindowListTests.startAsync("linux", new FakeRuntimeLauncher(connection), new FakeElectron(), device, process, files);
    await WindowListTests.openSecondAsync(electron, files);
    const [, second] = electron.windows;
    Assert.isDefined(second);

    await WindowListTests.closeAsync(electron, "linux", second);
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(process, "The bounds and layout of a window").length === 1);

    Assert.areEqual(
      JSON.stringify(["The bounds and layout of a window that closed could not be forgotten: This device has no identity, so the window's layout and Do not disturb are not kept."]),
      JSON.stringify(MainProcessStartFixture.readErrors(process, "The bounds and layout of a window")));
    Assert.isFalse(connection.calls.includes("desktop.forgetWindowState"));
  }

  @TestMethod
  public async keepsEveryWindowListedWhenTheAppQuitsAndOpensNoNewWindowWhileItQuits(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const stopping = Promise.withResolvers<Response>();
    connection.deferred.set("desktop.stop", () => stopping.promise);
    const files = new FakeDeviceFiles();
    const electron = await WindowListTests.startAsync("linux", new FakeRuntimeLauncher(connection), undefined, undefined, undefined, files);
    const key = await WindowListTests.openSecondAsync(electron, files);
    await WindowListTests.showAllAsync(electron);

    electron.app.quit();
    for (const window of electron.windows)
      await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
    await Condition.waitAsync(() => connection.calls.includes("desktop.stop"));
    const opened = electron.ipcMain.invoke("desktop:windowAction", WindowListTests.event(1), "NewWindow");
    stopping.resolve(Response.success("r", null));
    await Condition.waitAsync(() => electron.app.calls.includes("quit"));

    Assert.areEqual(false, opened);
    Assert.areEqual(2, electron.windows.length);
    Assert.areEqual(JSON.stringify(["main", key]), JSON.stringify(WindowListTests.keys(files)));
    Assert.isFalse(connection.calls.includes("desktop.forgetWindowState"));
  }

  @TestMethod
  public async logsAListOfWindowsItCannotKeep(): Promise<void> {
    const files = new FakeDeviceFiles();
    files.windowList.writeFailure = new Error("The disk is full.");
    const process = new FakeMainProcessEnvironment("linux");
    await WindowListTests.startAsync("linux", new FakeRuntimeLauncher(), new FakeElectron(), new FakeDeviceIdentity(), process, files);
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(process, "The list of the open windows").length > 0);

    Assert.areEqual(JSON.stringify(["The list of the open windows could not be kept, so the next start may open other windows: Error: The disk is full."]),
      JSON.stringify(MainProcessStartFixture.readErrors(process, "The list of the open windows")));
  }

  @TestMethod
  public async keepsOneWindowAndNoListForAnAppThatAllowsOne(): Promise<void> {
    const files = new FakeDeviceFiles();
    files.windowList.kept = { windows: [WindowListTests.KEY, "main"] };
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), undefined, undefined, undefined, files);

    const opened = electron.ipcMain.invoke("desktop:windowAction", MainProcessStartFixture.trustedEvent("linux", 1), "NewWindow");
    await setImmediate();

    Assert.areEqual(false, opened);
    Assert.areEqual(1, electron.windows.length);
    Assert.areEqual(JSON.stringify([0, 0]), JSON.stringify([files.windowList.reads, files.windowList.writes.length]));
  }

  @TestMethod
  public async asksTheWindowsInTurnWhenQuittingAndStopsWithoutSavingAtTheFirstThatKeepsADocumentOpen(): Promise<void> {
    const files = new FakeDeviceFiles();
    const electron = new FakeElectron();
    electron.answersCloseAsks = false;
    await WindowListTests.startAsync("linux", new FakeRuntimeLauncher(new FakeRuntimeConnection()), electron, undefined, undefined, files);
    await WindowListTests.openSecondAsync(electron, files);
    await WindowListTests.showAllAsync(electron);

    electron.app.quit();
    await Condition.waitAsync(() => WindowListTests.closeRequestsOf(electron).length === 1);
    const [asked] = WindowListTests.closeRequestsOf(electron);
    Assert.isDefined(asked);
    await setImmediate();
    const isAlone = WindowListTests.closeRequestsOf(electron).length === 1;
    electron.ipcMain.invoke("desktop:closeAnswer", WindowListTests.event(asked.window), asked.requestId, false);
    await setImmediate();
    await setImmediate();

    Assert.isTrue(isAlone);
    Assert.areEqual("Ask", WindowListTests.closeRequestsOf(electron).map(t => t.kind).join(","));
    Assert.isTrue(electron.windows.every(t => !t.isGone));
  }

  @TestMethod
  public async keepsOnlyTheWindowThatStoppedTheQuitWhenBothAreClosedWhileItAsks(): Promise<void> {
    for (const phase of ["Ask", "Save"]) {
      const files = new FakeDeviceFiles();
      const electron = new FakeElectron();
      electron.answersCloseAsks = phase === "Save";
      await WindowListTests.startAsync("linux", new FakeRuntimeLauncher(new FakeRuntimeConnection()), electron, undefined, undefined, files);
      await WindowListTests.openSecondAsync(electron, files);
      await WindowListTests.showAllAsync(electron);
      const asksOf = (kind: string): readonly SentCloseRequest[] => WindowListTests.closeRequestsOf(electron).filter(t => t.kind === kind);

      electron.app.quit();
      await Condition.waitAsync(() => asksOf(phase).length === (phase === "Ask" ? 1 : 2));
      for (const window of electron.windows)
        window.close();
      for (const [index, asked] of asksOf(phase).entries())
        electron.ipcMain.invoke("desktop:closeAnswer", WindowListTests.event(asked.window), asked.requestId, index > 0);
      const kept = asksOf(phase)[0]?.window;
      const earlier = WindowListTests.closeRequestsOf(electron).length;
      const seen = new Set(WindowListTests.closeRequestsOf(electron).map(t => t.requestId));
      const later: SentCloseRequest[] = [];
      await Condition.waitAsync(() => {
        for (const asked of WindowListTests.closeRequestsOf(electron).filter(t => !seen.has(t.requestId))) {
          seen.add(asked.requestId);
          later.push(asked);
          electron.ipcMain.invoke("desktop:closeAnswer", WindowListTests.event(asked.window), asked.requestId, true);
        }
        return electron.windows.some(t => t.isGone);
      });
      await setImmediate();

      Assert.areEqual(String(kept), electron.windows.filter(t => !t.isGone).map(t => t.webContents.id).join(","), phase);
      Assert.isTrue(earlier > 0 && later.length > 0, phase);
      Assert.isFalse(later.some(t => t.window === kept), phase);
    }
  }

  @TestMethod
  @TestData(false, "SaveFailed")
  @TestData(true, "KeptUnsavedText")
  public async tellsTheRuntimeWhatKeptItOpenWhenAWindowWasKeptForItsTextWhileAnotherAsked(isOtherSaved: boolean, expected: string): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const launcher = new FakeRuntimeLauncher(connection);
    const files = new FakeDeviceFiles();
    const electron = await WindowListTests.startAsync("linux", launcher, undefined, undefined, undefined, files);
    await WindowListTests.openSecondAsync(electron, files);
    await WindowListTests.showAllAsync(electron);
    const savesOf = (): readonly SentCloseRequest[] => WindowListTests.closeRequestsOf(electron).filter(t => t.kind === "Save");
    electron.ipcMain.invoke("desktop:setUnsavedText", WindowListTests.event(1), true);
    mock.timers.enable({ apis: ["setTimeout"] });
    try {
      launcher.listener?.onEvent(new Event(ShellEvents.quitting, null));
      await Condition.waitAsync(() => savesOf().length === 2);
      const other = savesOf().find(t => t.window === 2);
      electron.ipcMain.invoke("desktop:closeHold", WindowListTests.event(2), other?.requestId);
      mock.timers.tick(5_000);
      await Condition.waitAsync(() => electron.dialog.boxes.length === 1);
      electron.dialog.pendingBoxes[0]?.({ response: 0, checkboxChecked: false });
      electron.ipcMain.invoke("desktop:closeAnswer", WindowListTests.event(2), other?.requestId, isOtherSaved);
      await Condition.waitAsync(() => connection.calls.includes("desktop.quitAnswered"));
    }
    finally {
      mock.timers.reset();
    }

    Assert.areEqual(JSON.stringify([{ answer: expected }]), JSON.stringify(WindowListTests.payloadsOf(connection, "desktop.quitAnswered")));
    Assert.isTrue(electron.windows.every(t => !t.isGone));
  }

  private static closeRequestsOf(electron: FakeElectron): readonly SentCloseRequest[] {
    return electron.windows.flatMap(t => t.webContents.sent.filter(u => u[0] === "desktop:closeRequest").map(u => new SentCloseRequest(t.webContents.id, String(u[1]), String(u[2]))));
  }

  private static startAsync(platform: string, launcher: FakeRuntimeLauncher, electron: FakeElectron = new FakeElectron(), device: FakeDeviceIdentity = new FakeDeviceIdentity(),
    process: FakeMainProcessEnvironment = new FakeMainProcessEnvironment(platform), files: FakeDeviceFiles = new FakeDeviceFiles()): Promise<FakeElectron> {
    return MainProcessStartFixture.startReadyAsync(platform, launcher, electron, device, process, files, undefined, null, true);
  }

  private static async openSecondAsync(electron: FakeElectron, files: FakeDeviceFiles, platform: string = "linux"): Promise<string> {
    Assert.areEqual(true, electron.ipcMain.invoke("desktop:windowAction", MainProcessStartFixture.trustedEvent(platform, 1), "NewWindow"));
    await Condition.waitAsync(() => WindowListTests.keys(files).length === 2 && electron.windows.length === 2);
    return WindowListTests.keys(files)[1] ?? String.empty;
  }

  private static async openThirdAsync(electron: FakeElectron, files: FakeDeviceFiles, platform: string): Promise<string> {
    Assert.areEqual(true, electron.ipcMain.invoke("desktop:windowAction", MainProcessStartFixture.trustedEvent(platform, 1), "NewWindow"));
    await Condition.waitAsync(() => WindowListTests.keys(files).length === 3 && electron.windows.length === 3);
    return WindowListTests.keys(files)[2] ?? String.empty;
  }

  private static async openFromDockAsync(electron: FakeElectron, dock: FakeDockHost, files: FakeDeviceFiles, isKept: boolean): Promise<void> {
    MainProcessStartFixture.click(electron.menu.templates.find(t => t === dock.menus[0])?.find(t => t.label === "New Window"));
    await Condition.waitAsync(() => electron.windows.length === 2 && WindowListTests.keys(files).length === (isKept ? 2 : 1) && WindowListTests.keys(files).at(-1) !== "main");
  }

  private static payloadsOf(connection: FakeRuntimeConnection, method: string): unknown[] {
    return connection.calls.flatMap((t, index) => t === method ? [connection.payloads[index]] : []);
  }

  private static async showAllAsync(electron: FakeElectron): Promise<void> {
    for (const window of electron.windows)
      await MainProcessStartFixture.showAsync(electron, "linux", window);
  }

  private static async closeAsync(electron: FakeElectron, platform: string, window: FakeMainProcessWindow): Promise<void> {
    await MainProcessStartFixture.showAsync(electron, platform, window);
    window.close();
    await MainProcessStartFixture.answerSaveAsync(electron, platform, window, 1);
    await Condition.waitAsync(() => window.isGone);
  }

  private static event(window: number): IIpcEvent {
    return MainProcessStartFixture.trustedEvent("linux", window);
  }

  private static keys(files: FakeDeviceFiles): string[] {
    return WindowListTests.keysIn(files.windowList);
  }

  private static keysIn(store: FakeDeviceFileStore): string[] {
    const kept = store.kept?.["windows"];
    return Array.isArray(kept) ? kept.map(t => String(t)) : [];
  }

  private static boundsOf(window: FakeMainProcessWindow): string {
    const { x, y, width, height } = window.bounds;
    return [x, y, width, height].join(",");
  }

  private static async requestAsync(electron: FakeElectron, event: IIpcEvent, method: string): Promise<Response> {
    return Response.fromJson(await electron.ipcMain.invoke("desktop:request", event, method, null));
  }

  private static sentFor(connection: FakeRuntimeConnection, method: string): string[] {
    return connection.calls.flatMap((t, index) => t === method ? [`${String(connection.windows[index])} ${String(connection.windowKeys[index])}`] : []);
  }

  private static async invokeAsync(electron: FakeElectron, channel: string, event: IIpcEvent, ...values: unknown[]): Promise<JsonObject> {
    return JsonReader.fromValue(await electron.ipcMain.invoke(channel, event, ...values)).toJson();
  }
}
