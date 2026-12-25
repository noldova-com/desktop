/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { resolve } from "node:path";
import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { Response } from "@noldova/desktop.protocol";

import { Condition } from "../fixtures/condition.fixture.js";
import { FakeDeviceFiles } from "../fixtures/fake-device-files.fixture.js";
import { FakeDeviceIdentity } from "../fixtures/fake-device-identity.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import { FakePreventableEvent } from "../fixtures/fake-preventable-event.fixture.js";
import { FakeRuntimeConnection } from "../fixtures/fake-runtime-connection.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";

@TestClass
export class OpenPathTests {
  private static readonly FOLDER: string = resolve("started", "here");
  private static readonly ELECTRON: string = "/opt/electron";
  private static readonly APP: string = "/src/app";
  private static readonly REFUSED: string = "No module opens the path";

  @TestMethod
  public async opensANewWindowShiftedFromTheLastOneForAnotherStartAndGivesItThePathOnce(): Promise<void> {
    const electron = await OpenPathTests.startAsync("linux");

    electron.app.emit("second-instance", {}, [OpenPathTests.ELECTRON, "--flag", OpenPathTests.APP, "notes/today.md"], OpenPathTests.FOLDER);
    await Condition.waitAsync(() => electron.windows.length === 2);
    const paths = [await OpenPathTests.takeAsync(electron, 2, true), await OpenPathTests.takeAsync(electron, 2, true), await OpenPathTests.takeAsync(electron, 1, true)];

    Assert.areEqual(JSON.stringify([resolve(OpenPathTests.FOLDER, "notes/today.md"), null, null]), JSON.stringify(paths));
    Assert.areEqual("100,80,1280,800|132,112,1280,800", electron.windows.map(t => [t.bounds.x, t.bounds.y, t.bounds.width, t.bounds.height].join(",")).join("|"));
  }

  @TestMethod
  public async opensAnEmptyWindowForAnotherStartWithoutAPath(): Promise<void> {
    const electron = await OpenPathTests.startAsync("win32");

    electron.app.emit("second-instance", {}, [OpenPathTests.ELECTRON, OpenPathTests.APP], OpenPathTests.FOLDER);
    await Condition.waitAsync(() => electron.windows.length === 2);

    Assert.isNull(await OpenPathTests.takeAsync(electron, 2, true, "win32"));
  }

  @TestMethod
  public async logsThePathAndGivesNoneWhenNoModuleOpensIt(): Promise<void> {
    const process = new FakeMainProcessEnvironment("linux");
    const electron = await OpenPathTests.startAsync("linux", process);

    electron.app.emit("second-instance", {}, [OpenPathTests.ELECTRON, OpenPathTests.APP, "notes"], OpenPathTests.FOLDER);
    await Condition.waitAsync(() => electron.windows.length === 2);
    const untrusted = await electron.ipcMain.invoke("desktop:takeOpenPath", { sender: { id: 2 }, senderFrame: null }, true);
    const refused = await OpenPathTests.takeAsync(electron, 2, false);
    const again = await OpenPathTests.takeAsync(electron, 2, true);

    Assert.areEqual(JSON.stringify([null, null, null]), JSON.stringify([untrusted, refused, again]));
    Assert.areEqual(JSON.stringify([`No module opens the path the app was launched with, so the window opened without it: ${resolve(OpenPathTests.FOLDER, "notes")}`]),
      JSON.stringify(MainProcessStartFixture.readErrors(process, OpenPathTests.REFUSED)));
  }

  @TestMethod
  public async givesThePathOfTheFirstStartToTheWindowItRestoresLast(): Promise<void> {
    const process = new FakeMainProcessEnvironment("linux", [OpenPathTests.ELECTRON, OpenPathTests.APP, "--data-dir=/data", "notes"]);
    const electron = await OpenPathTests.startAsync("linux", process);

    Assert.areEqual(1, electron.windows.length);
    Assert.areEqual(resolve(process.workingDirectory, "notes"), await OpenPathTests.takeAsync(electron, 1, true));
  }

  @TestMethod
  public async takesNoPathFromTheCommandLineOfTheFirstStartOnMacOS(): Promise<void> {
    const process = new FakeMainProcessEnvironment("darwin", [OpenPathTests.ELECTRON, OpenPathTests.APP, "-NSDocumentRevisionsDebugMode", "YES"]);
    const electron = await OpenPathTests.startAsync("darwin", process);

    Assert.areEqual(1, electron.windows.length);
    Assert.isNull(await OpenPathTests.takeAsync(electron, 1, true, "darwin"));
  }

  @TestMethod
  public async opensThePathsMacOSGivesBeforeTheBarrierInTheLastWindowAndANewOne(): Promise<void> {
    const electron = new FakeElectron();
    await MainProcessStartFixture.startAsync(electron, new FakeMainProcessEnvironment("darwin"), undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, null, true);
    const early = [new FakePreventableEvent(), new FakePreventableEvent()];

    electron.app.emit("open-file", early[0], "/Users/person/one.md");
    electron.app.emit("open-file", early[1], "/Users/person/two.md");
    electron.app.emit("second-instance", {}, [OpenPathTests.ELECTRON, OpenPathTests.APP, "ignored.md"], OpenPathTests.FOLDER);
    await MainProcessStartFixture.openAsync(electron);
    await Condition.waitAsync(() => electron.windows.length === 2);
    const paths = [await OpenPathTests.takeAsync(electron, 1, true, "darwin"), await OpenPathTests.takeAsync(electron, 2, true, "darwin")];

    Assert.areEqual(JSON.stringify([true, true]), JSON.stringify(early.map(t => t.isPrevented)));
    Assert.areEqual(JSON.stringify(["/Users/person/one.md", "/Users/person/two.md"]), JSON.stringify(paths));
  }

  @TestMethod
  public async opensThePathOfALaterLaunchBeforeTheBarrierInANewWindowAndNoneInTheRestoredOne(): Promise<void> {
    const electron = new FakeElectron();
    await MainProcessStartFixture.startAsync(electron, new FakeMainProcessEnvironment("linux"), undefined, undefined, undefined, undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, null, true);

    electron.app.emit("second-instance", {}, [OpenPathTests.ELECTRON, OpenPathTests.APP, "notes/later.md"], OpenPathTests.FOLDER);
    await MainProcessStartFixture.openAsync(electron);
    await Condition.waitAsync(() => electron.windows.length === 2);
    const paths = [await OpenPathTests.takeAsync(electron, 1, true), await OpenPathTests.takeAsync(electron, 2, true)];

    Assert.areEqual(JSON.stringify([null, resolve(OpenPathTests.FOLDER, "notes/later.md")]), JSON.stringify(paths));
  }

  @TestMethod
  public async resolvesAnAppImagesLaunchPathsAgainstTheFolderEachLaunchRanIn(): Promise<void> {
    const process = new FakeMainProcessEnvironment("linux", [OpenPathTests.ELECTRON, OpenPathTests.APP, "first.md"], {
      APPIMAGE: "/home/person/Applications/Noldova Desktop Sample.AppImage",
      APPDIR: "/electron",
      OWD: "/home/person/work"
    });
    const electron = await OpenPathTests.startAsync("linux", process);

    electron.app.emit("second-instance", {}, [OpenPathTests.ELECTRON, OpenPathTests.APP, "later.md"], OpenPathTests.FOLDER, { startFolder: "/home/person/other" });
    electron.app.emit("second-instance", {}, [OpenPathTests.ELECTRON, OpenPathTests.APP, "older.md"], OpenPathTests.FOLDER, null);
    await Condition.waitAsync(() => electron.windows.length === 3);
    const paths = [1, 2, 3].map(t => OpenPathTests.takeAsync(electron, t, true));

    Assert.areEqual(JSON.stringify([{ startFolder: "/home/person/work" }]), JSON.stringify(electron.app.lockData));
    Assert.areEqual(JSON.stringify([resolve("/home/person/work", "first.md"), resolve("/home/person/other", "later.md"), resolve(OpenPathTests.FOLDER, "older.md")]),
      JSON.stringify(await Promise.all(paths)));
  }

  @TestMethod
  public async opensANewWindowForAPathMacOSGivesOnceStartedAndOpensNoneOnAnotherStart(): Promise<void> {
    const electron = await OpenPathTests.startAsync("darwin");
    const event = new FakePreventableEvent();

    electron.app.emit("second-instance", {}, [OpenPathTests.ELECTRON, OpenPathTests.APP, "ignored.md"], OpenPathTests.FOLDER);
    const afterStart = electron.windows.length;
    electron.app.emit("open-file", event, "/Users/person/three.md");
    await Condition.waitAsync(() => electron.windows.length === 2);

    Assert.areEqual(1, afterStart);
    Assert.isTrue(event.isPrevented);
    Assert.areEqual("/Users/person/three.md", await OpenPathTests.takeAsync(electron, 2, true, "darwin"));
  }

  @TestMethod
  public async opensAWindowAtTheDefaultPlaceForAPathMacOSGivesWhileNoWindowIsOpen(): Promise<void> {
    const electron = await OpenPathTests.startAsync("darwin");
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "darwin", window);
    window.bounds = { x: 400, y: 300, width: 900, height: 600 };
    window.close();
    await MainProcessStartFixture.answerSaveAsync(electron, "darwin", window, 1);
    await Condition.waitAsync(() => window.isGone);

    electron.app.emit("open-file", new FakePreventableEvent(), "/Users/person/four.md");
    await Condition.waitAsync(() => electron.windows.length === 2);
    const opened = electron.windows[1];

    Assert.isDefined(opened);
    Assert.areEqual("100,80,1280,800", [opened.bounds.x, opened.bounds.y, opened.bounds.width, opened.bounds.height].join(","));
    Assert.areEqual("/Users/person/four.md", await OpenPathTests.takeAsync(electron, 2, true, "darwin"));
  }

  @TestMethod
  public async opensNoWindowForAnotherStartBeforeTheBarrierWithoutAPathOrWhileTheAppQuits(): Promise<void> {
    const connection = new FakeRuntimeConnection();
    const stopping = Promise.withResolvers<Response>();
    connection.deferred.set("desktop.stop", () => stopping.promise);
    const electron = new FakeElectron();
    await MainProcessStartFixture.startAsync(electron, new FakeMainProcessEnvironment("linux"), new FakeRuntimeLauncher(connection), undefined, undefined, undefined, undefined,
      undefined, undefined, undefined, undefined, undefined, undefined, null, true);

    electron.app.emit("second-instance", {}, [OpenPathTests.ELECTRON, OpenPathTests.APP], OpenPathTests.FOLDER);
    await MainProcessStartFixture.openAsync(electron);
    await setImmediate();
    const afterStart = electron.windows.length;
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "linux", window);
    electron.app.quit();
    await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
    await Condition.waitAsync(() => connection.calls.includes("desktop.stop"));
    electron.app.emit("second-instance", {}, [OpenPathTests.ELECTRON, OpenPathTests.APP, "notes"], OpenPathTests.FOLDER);
    const whileQuitting = electron.windows.length;
    stopping.resolve(Response.success("r", null));
    await Condition.waitAsync(() => electron.app.calls.includes("quit"));

    Assert.areEqual(JSON.stringify([1, 1]), JSON.stringify([afterStart, whileQuitting]));
  }

  @TestMethod
  public async takesNoPathAndOpensNoWindowForItInAnAppThatAllowsOne(): Promise<void> {
    const process = new FakeMainProcessEnvironment("linux", [OpenPathTests.ELECTRON, OpenPathTests.APP, "notes"]);
    const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), new FakeElectron(), new FakeDeviceIdentity(), process);

    electron.app.emit("second-instance", {}, [OpenPathTests.ELECTRON, OpenPathTests.APP, "other"], OpenPathTests.FOLDER);
    await setImmediate();

    Assert.areEqual(JSON.stringify([1, 0]), JSON.stringify([electron.windows.length, electron.app.count("open-file")]));
    Assert.isNull(await OpenPathTests.takeAsync(electron, 1, true));
  }

  private static startAsync(platform: string, process: FakeMainProcessEnvironment = new FakeMainProcessEnvironment(platform)): Promise<FakeElectron> {
    return MainProcessStartFixture.startReadyAsync(platform, new FakeRuntimeLauncher(), new FakeElectron(), new FakeDeviceIdentity(), process, new FakeDeviceFiles(),
      undefined, null, true);
  }

  private static async takeAsync(electron: FakeElectron, window: number, hasOpener: boolean, platform: string = "linux"): Promise<unknown> {
    return await electron.ipcMain.invoke("desktop:takeOpenPath", MainProcessStartFixture.trustedEvent(platform, window), hasOpener);
  }
}
