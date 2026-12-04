/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */
import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { Condition } from "../fixtures/condition.fixture.js";
import { FakeDockHost } from "../fixtures/fake-dock-host.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";

@TestClass
export class LauncherEntriesTests {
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
}
