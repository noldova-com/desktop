/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import "@noldova/context.core";
import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { Failure, FailureCode, Response } from "@noldova/desktop.protocol";

import { Condition } from "../fixtures/condition.fixture.js";
import { FakeDockHost } from "../fixtures/fake-dock-host.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import { FakeRuntimeConnection } from "../fixtures/fake-runtime-connection.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { TrayFixture } from "../fixtures/tray.fixture.js";

@TestClass
export class LauncherEntriesTests {
  private static readonly NOT_READ: string = "The modules' launcher entries could not be read, so the menus wait for their next change: ";

  @TestMethod
  public async givesAManyWindowsAppsJumpListANewWindowTaskThatRelaunchesItsProgramWithTheNewWindowSwitch(): Promise<void> {
    const electron = new FakeElectron(true, true);
    const process = new FakeMainProcessEnvironment("win32");

    await MainProcessStartFixture.startReadyAsync("win32", new FakeRuntimeLauncher(), electron, undefined, process, undefined, undefined, null, true);
    const [tasks] = electron.app.userTasks;
    const [task] = tasks ?? [];

    Assert.areEqual(1, electron.app.userTasks.length);
    Assert.areEqual(1, tasks?.length);
    Assert.areEqual(JSON.stringify({ title: "New window", description: "Open a new window", program: process.execPath, iconPath: process.execPath, iconIndex: 0 }),
      JSON.stringify({ title: task?.title, description: task?.description, program: task?.program, iconPath: task?.iconPath, iconIndex: task?.iconIndex }));
    Assert.areEqual(`${MainProcessStartFixture.firstWindow(electron).appDetails?.relaunchCommand ?? String.empty} --new-window`, `"${task?.program ?? String.empty}" ${task?.arguments ?? String.empty}`);
  }

  @TestMethod
  @TestData("win32")
  @TestData("linux")
  public async opensANewWindowWithNoPathWhenTheTaskOrActionLaunchesTheAppAgain(platform: string): Promise<void> {
    const electron = new FakeElectron(true, true);
    const process = new FakeMainProcessEnvironment(platform);
    await MainProcessStartFixture.startReadyAsync(platform, new FakeRuntimeLauncher(), electron, undefined, process, undefined, undefined, null, true);

    electron.app.emit("second-instance", {}, [process.execPath, "--new-window"], process.workingDirectory);
    await Condition.waitAsync(() => electron.windows.length === 2);

    Assert.isNull(await electron.ipcMain.invoke("desktop:takeOpenPath", MainProcessStartFixture.trustedEvent(platform, 2), true));
  }

  @TestMethod
  public async clearsTheJumpListOfAnAppWithOneWindow(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("win32", new FakeRuntimeLauncher(), new FakeElectron(true, true));

    Assert.areEqual("[[]]", JSON.stringify(electron.app.userTasks));
  }

  @TestMethod
  public async givesAManyWindowsAppsDockMenuANewWindowItemThatOpensAWindow(): Promise<void> {
    const electron = new FakeElectron();
    const dock = new FakeDockHost();
    electron.app.dock = dock;

    await MainProcessStartFixture.startReadyAsync("darwin", new FakeRuntimeLauncher(), electron, undefined, undefined, undefined, undefined, null, true);
    const menu = electron.menu.templates.find(t => t === dock.menus[0]);
    MainProcessStartFixture.click(menu?.find(t => t.label === "New Window"));
    await Condition.waitAsync(() => electron.windows.length === 2);

    Assert.areEqual(1, dock.menus.length);
    Assert.areEqual("New Window", menu?.map(t => t.label).join(","));
    Assert.areEqual(2, electron.windows.length);
  }

  @TestMethod
  @TestData("darwin", false)
  @TestData("linux", true)
  public async addsNoDockMenuOrJumpListToAnAppWithOneWindowOrOnLinux(platform: string, isManyWindows: boolean): Promise<void> {
    const electron = new FakeElectron();
    const dock = new FakeDockHost();
    electron.app.dock = dock;

    await MainProcessStartFixture.startReadyAsync(platform, new FakeRuntimeLauncher(), electron, undefined, undefined, undefined, undefined, null, isManyWindows);

    Assert.areEqual("0,0", [dock.menus.length, electron.app.userTasks.length].join(","));
  }

  @TestMethod
  public async listsTheModulesEntriesInTheTrayUntilTheyGo(): Promise<void> {
    const fixture = new TrayFixture("win32");
    await fixture.startAsync();
    const before = fixture.rows;

    fixture.send("launcherEntries", { entries: [TrayFixture.entry("clock.ring", "Ring"), TrayFixture.entry("clock.stop", "Stop")], sequence: 1 });
    const listed = fixture.rows;
    fixture.send("launcherEntries", { entries: [TrayFixture.entry("clock.stop", "Stop the bell")], sequence: 2 });
    const replaced = fixture.rows;
    fixture.send("launcherEntries", { entries: [], sequence: 3 });

    Assert.areEqual(JSON.stringify(["Ring", "Stop", "-", ...before]), JSON.stringify(listed));
    Assert.areEqual(JSON.stringify(["Stop the bell", "-", ...before]), JSON.stringify(replaced));
    Assert.areEqual(JSON.stringify(before), JSON.stringify(fixture.rows));
  }

  @TestMethod
  public async runsAnEntrysCommandInTheWindowFromTheTrayAndTheDock(): Promise<void> {
    const fixture = new TrayFixture("darwin");
    const dock = new FakeDockHost();
    fixture.electron.app.dock = dock;
    await fixture.startAsync(undefined, null, true, true, true);
    fixture.send("launcherEntries", { entries: [TrayFixture.entry("clock.ring", "Ring & wait")], sequence: 1 });
    const menu = fixture.electron.menu.templates.find(t => t === dock.menus.at(-1));

    fixture.click("Ring && wait");
    const fromTray = await LauncherEntriesTests.takeAsync(fixture);
    MainProcessStartFixture.click(menu?.find(t => t.label === "Ring && wait"));
    const fromDock = await LauncherEntriesTests.takeAsync(fixture);

    const command = JSON.stringify({ name: "clock.open", arguments: { alarm: "Ring & wait" } });
    Assert.areEqual("New Window,Ring && wait", menu?.map(t => t.label).join(","));
    Assert.areEqual(command, JSON.stringify(fromTray));
    Assert.areEqual(command, JSON.stringify(fromDock));
  }

  @TestMethod
  public async givesAnAppWithOneWindowADockMenuOnlyWhileAModuleOffersEntries(): Promise<void> {
    const fixture = new TrayFixture("darwin");
    const dock = new FakeDockHost();
    fixture.electron.app.dock = dock;
    await fixture.startAsync();
    const before = dock.menus.length;

    fixture.send("launcherEntries", { entries: [TrayFixture.entry("clock.ring", "Ring")], sequence: 1 });
    fixture.send("launcherEntries", { entries: [], sequence: 2 });
    fixture.send("launcherEntries", { entries: [], sequence: 3 });

    Assert.areEqual(0, before);
    Assert.areEqual("Ring|", dock.menus.map(t => fixture.electron.menu.templates.find(u => u === t)?.map(u => u.label).join(",")).join("|"));
  }

  @TestMethod
  public async readsTheEntriesOnceTheRuntimeIsReadyAndIgnoresAnOlderChange(): Promise<void> {
    const fixture = new TrayFixture("win32");
    fixture.connection.answers.set("desktop.launcherEntries", Response.success("r", { entries: [TrayFixture.entry("clock.ring", "Ring")], sequence: 3 }));

    await fixture.startAsync();
    await Condition.waitAsync(() => fixture.rows.includes("Ring"));
    fixture.send("launcherEntries", { entries: [], sequence: 2 });

    Assert.areEqual("Ring", fixture.rows[0]);
    Assert.areEqual(0, MainProcessStartFixture.readErrors(fixture.process, LauncherEntriesTests.NOT_READ).length);
  }

  @TestMethod
  public async dropsTheEntriesAndALateAnswerWhenTheRuntimeGoesAway(): Promise<void> {
    const fixture = new TrayFixture("win32");
    const late = Promise.withResolvers<Response>();
    fixture.connection.deferred.set("desktop.launcherEntries", () => late.promise);
    await fixture.startAsync();
    fixture.send("launcherEntries", { entries: [TrayFixture.entry("clock.ring", "Ring")], sequence: 1 });
    const listed = fixture.rows.includes("Ring");

    fixture.launcher.listener?.onDisconnected(null);
    late.resolve(Response.success("r", { entries: [TrayFixture.entry("clock.late", "Late")], sequence: 2 }));
    await setImmediate();

    Assert.isTrue(listed);
    Assert.areEqual(String.empty, fixture.rows.filter(t => t === "Ring" || t === "Late").join(","));
  }

  @TestMethod
  @TestData(false, "")
  @TestData(true, "Stop")
  public async showsNoEntriesOfARuntimeThatWentBeforeTheFirstWindow(isReplaced: boolean, expected: string): Promise<void> {
    const fixture = new TrayFixture("win32");
    const saved = Promise.withResolvers<JsonObject | null>();
    const next = new FakeRuntimeConnection();
    const later = Promise.withResolvers<FakeRuntimeConnection>();
    next.answers.set("desktop.launcherEntries", Response.success("r", { entries: [TrayFixture.entry("clock.stop", "Stop")], sequence: 1 }));
    fixture.files.windowList.heldReads.push(saved.promise);
    fixture.launcher.answerNext(isReplaced ? next : later.promise);
    await MainProcessStartFixture.startAsync(fixture.electron, fixture.process, fixture.launcher, undefined, fixture.files, undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, null, true);
    await fixture.electron.app.becomeReadyAsync();
    await Condition.waitAsync(() => fixture.launcher.connections.length === 1);
    await setImmediate();

    fixture.send("launcherEntries", { entries: [TrayFixture.entry("clock.ring", "Ring")], sequence: 5 });
    fixture.launcher.listener?.onDisconnected(null);
    await Condition.waitAsync(() => fixture.launcher.listeners.length === 2);
    await setImmediate();
    const before = fixture.electron.windows.length;
    saved.resolve(null);
    await Condition.waitAsync(() => fixture.electron.windows.length > 0 && next.calls.includes("desktop.launcherEntries") === isReplaced);
    await setImmediate();
    const rows = fixture.rows;
    later.resolve(next);
    await Condition.waitAsync(() => next.calls.includes("desktop.launcherEntries"));
    await setImmediate();

    Assert.areEqual(0, before);
    Assert.areEqual(expected, rows.filter(t => t === "Ring" || t === "Stop").join(","));
  }

  @TestMethod
  public async logsAnAnswerOrChangeItCannotReadAndKeepsTheEntriesItHad(): Promise<void> {
    const fixture = new TrayFixture("win32");
    fixture.connection.answers.set("desktop.launcherEntries", Response.failure("r", new Failure(FailureCode.Unavailable, "The runtime is stopping.")));
    await fixture.startAsync();
    await Condition.waitAsync(() => MainProcessStartFixture.readErrors(fixture.process, LauncherEntriesTests.NOT_READ).length > 0);
    fixture.send("launcherEntries", { entries: [TrayFixture.entry("clock.ring", "Ring")], sequence: 1 });

    fixture.send("launcherEntries", { entries: "Ring", sequence: 2 });

    Assert.areEqual("Ring", fixture.rows[0]);
    Assert.areEqual(2, MainProcessStartFixture.readErrors(fixture.process, LauncherEntriesTests.NOT_READ).length);
    Assert.areEqual(`${LauncherEntriesTests.NOT_READ}The runtime is stopping.`, MainProcessStartFixture.readErrors(fixture.process, LauncherEntriesTests.NOT_READ)[0]);
  }

  private static async takeAsync(fixture: TrayFixture): Promise<unknown> {
    return await fixture.electron.ipcMain.invoke("desktop:takeCommand", MainProcessStartFixture.trustedEvent("darwin", 1));
  }
}
