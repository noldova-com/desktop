/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { setImmediate } from "node:timers/promises";
import { pathToFileURL } from "node:url";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { Failure, FailureCode, Response } from "@noldova/desktop.protocol";

import { TemporaryFolderFixture } from "@noldova/desktop.runtime/testing";

import { BrowserLinks } from "../../src/services/browser-links.js";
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
  public async reportsAnUnavailableQueueAndKeepsOtherProfileFilesIntact(): Promise<void> {
    await using profile = await TemporaryFolderFixture.createAsync();
    const queue = resolve(profile.path, "pending-links");
    await writeFile(queue, "occupied");
    let errors = 0;
    const links = new BrowserLinks(profile.path, () => errors++);
    Assert.isFalse(links.keep("https://example.test/"));
    Assert.areEqual(0, links.take().length);
    Assert.areEqual(2, errors);
  }

  @TestMethod
  public async readsOnlyBoundedRegularFilesAndChecksStoredLinksAgain(): Promise<void> {
    await using profile = await TemporaryFolderFixture.createAsync();
    const pending = resolve(profile.path, "pending-links");
    await mkdir(resolve(pending, "directory.link"), { recursive: true });
    await writeFile(resolve(pending, "large.link"), "https://example.test/" + "a".repeat(32768));
    await writeFile(resolve(pending, "wrong.link"), pathToFileURL(resolve(profile.path, "private.html")).href);
    await writeFile(resolve(pending, "unfinished"), "https://example.test/");
    const links = new BrowserLinks(profile.path, () => Assert.isTrue(false));
    Assert.isTrue(links.keep("http://localhost/"));
    Assert.areEqual("http://localhost/", links.take().map(t => t.address).join());
    Assert.areEqual(0, links.take().length);
  }

  @TestMethod
  public async writesNoLinkWithALoginToTheDiskAndHandsItToTheRunningAppInstead(): Promise<void> {
    await using profile = await TemporaryFolderFixture.createAsync();
    const address = "http://person:word@192.168.1.1/";
    const fail = (): void => Assert.isTrue(false);
    const [starting, running, closed] = [new BrowserLinks(profile.path, fail, true), new BrowserLinks(profile.path, fail, true), new BrowserLinks(profile.path, fail)];

    Assert.isTrue(starting.keep(address, true));
    Assert.isFalse(existsSync(resolve(profile.path, "pending-links")));
    Assert.areEqual(address, starting.files.join());
    Assert.areEqual("true,false,false", [starting.files[0] ?? String.empty, "https://example.test/", "not an address"].map(t => running.keepHanded(t)).join());
    Assert.areEqual(JSON.stringify([{ address, isStartup: true }]), JSON.stringify(starting.take()));
    Assert.areEqual(JSON.stringify([{ address, isStartup: false }]), JSON.stringify(running.take()));
    Assert.areEqual("false,false", [closed.keep(address), closed.keepHanded(address)].join());
  }

  @TestMethod
  public async leavesTheFirstMacLinkUnmarkedAfterAnOrdinaryStart(): Promise<void> {
    await using profile = await TemporaryFolderFixture.createAsync();
    const process = new FakeMainProcessEnvironment("darwin", [OpenPathTests.ELECTRON, OpenPathTests.APP, `--user-data-dir=${profile.path}`]);
    const electron = new FakeElectron();
    let receive = (_address: string): void => undefined;
    electron.browser = { moduleId: "browser", defaultsAsync: () => Promise.resolve([true, false]), listen: listener => {
      receive = listener;
    } };
    await MainProcessStartFixture.startReadyAsync("darwin", new FakeRuntimeLauncher(), electron, new FakeDeviceIdentity(), process, new FakeDeviceFiles(), undefined, null, true);
    const address = "https://example.test/";
    receive(address);
    const event = MainProcessStartFixture.trustedEvent("darwin", 1);
    Assert.areEqual(JSON.stringify([{ address, isStartup: false }]), JSON.stringify(electron.ipcMain.invoke("desktop:takeBrowserLinks", event, "browser")));
  }

  @TestMethod
  public async acceptsMacLinksBeforeReadyAndWithNoWindowLeft(): Promise<void> {
    await using profile = await TemporaryFolderFixture.createAsync();
    const process = new FakeMainProcessEnvironment("darwin", [OpenPathTests.ELECTRON, OpenPathTests.APP, `--user-data-dir=${profile.path}`]);
    const electron = new FakeElectron();
    const url = "https://example.test/";
    let receive = (_address: string): void => undefined;
    electron.browser = { moduleId: "browser", defaultsAsync: () => Promise.resolve([true, false]), listen: listener => {
      receive = listener;
      queueMicrotask(() => {
        receive("file:///a");
        receive(url);
        receive(url);
      });
    } };
    await MainProcessStartFixture.startReadyAsync("darwin", new FakeRuntimeLauncher(), electron, new FakeDeviceIdentity(), process, new FakeDeviceFiles(), undefined, null, true);
    const take = (id: number): string => JSON.stringify(electron.ipcMain.invoke("desktop:takeBrowserLinks", MainProcessStartFixture.trustedEvent("darwin", id), "browser"));
    Assert.areEqual(JSON.stringify([{ address: url, isStartup: true }, { address: url, isStartup: false }]), take(1));

    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "darwin", window);
    window.close();
    await MainProcessStartFixture.answerSaveAsync(electron, "darwin", window, 1);
    await Condition.waitAsync(() => window.isGone);
    receive("file:///a");
    Assert.areEqual(1, electron.windows.length);
    receive(url);
    await Condition.waitAsync(() => electron.windows.length === 2);
    Assert.areEqual(JSON.stringify([{ address: url, isStartup: false }]), take(2));
    Assert.areEqual("[]", take(2));
  }

  @TestMethod
  public async reportsTheUnavailableProfileQueueWithoutLoggingTheAddress(): Promise<void> {
    await using profile = await TemporaryFolderFixture.createAsync();
    await writeFile(resolve(profile.path, "pending-links"), "occupied");
    const url = "https://example.test/private";
    const process = new FakeMainProcessEnvironment("linux", ["sample", "app", `--user-data-dir=${profile.path}`, "--open-web-link", "--", url]);
    const electron = new FakeElectron();
    electron.browser = { moduleId: "browser", defaultsAsync: () => Promise.resolve([false, false]), listen: () => undefined };
    await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), electron, new FakeDeviceIdentity(), process);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "Could not read or save a pending browser link.").length);
    Assert.isFalse(process.errors.includes(url));
  }

  @TestMethod
  public async holdsALinkUntilTheSandboxAllowsSitesAgain(): Promise<void> {
    await using profile = await TemporaryFolderFixture.createAsync();
    const url = "https://example.test/";
    const electron = new FakeElectron();
    electron.browser = { moduleId: "browser", defaultsAsync: () => Promise.resolve([true, false]), listen: () => undefined };
    electron.app.switches.set("no-sandbox", String.empty);
    const process = new FakeMainProcessEnvironment("linux", [OpenPathTests.ELECTRON, OpenPathTests.APP, `--user-data-dir=${profile.path}`, "--open-web-link", "--", url]);
    await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), electron, new FakeDeviceIdentity(), process);
    Assert.areEqual("[]", JSON.stringify(electron.ipcMain.invoke("desktop:takeBrowserLinks", MainProcessStartFixture.trustedEvent("linux", 1), "browser")));
    const next = new BrowserLinks(profile.path, () => Assert.isTrue(false));
    Assert.areEqual(url, next.take().map(t => t.address).join());
    Assert.areEqual(0, next.take().length);
  }

  @TestMethod
  @TestData(true, true, false, true)
  @TestData(false, true, false, false)
  @TestData(true, false, false, false)
  @TestData(true, true, true, false)
  public async onlyLetsTheFocusedInstalledBrowserAskAsThePerson(packaged: boolean, focused: boolean, elevated: boolean, expected: boolean): Promise<void> {
    const requests: boolean[] = [];
    const electron = new FakeElectron(true, packaged);
    electron.browser = { moduleId: "browser", defaultsAsync: (ask, log) => {
      requests.push(ask);
      if (ask)
        log("Cannot show the default browser settings.");
      return Promise.resolve([false, false]);
    }, listen: () => undefined };
    const process = new FakeMainProcessEnvironment("win32");
    process.elevation = elevated;
    await MainProcessStartFixture.startReadyAsync("win32", new FakeRuntimeLauncher(), electron, new FakeDeviceIdentity(), process);
    MainProcessStartFixture.firstWindow(electron).isFocusedNow = focused;
    const event = MainProcessStartFixture.trustedEvent("win32", 1);
    await electron.ipcMain.invoke("desktop:browserDefaults", event, "browser", false);
    await electron.ipcMain.invoke("desktop:browserDefaults", event, "browser", true);
    Assert.areEqual([false, expected].join(), requests.join());
    Assert.areEqual(expected ? 1 : 0, MainProcessStartFixture.readErrors(process, "Cannot show the default browser settings.").length);
  }

  @TestMethod
  public async opensAnotherWindowForALinuxMenuLaunchWithoutAnAddress(): Promise<void> {
    await using profile = await TemporaryFolderFixture.createAsync();
    const args = ["sample", "app", `--user-data-dir=${profile.path}`];
    const electron = new FakeElectron();
    electron.browser = { moduleId: "browser", defaultsAsync: () => Promise.resolve([false, false]), listen: () => undefined };
    const process = new FakeMainProcessEnvironment("linux", args);
    await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), electron, new FakeDeviceIdentity(), process, new FakeDeviceFiles(), undefined, null, true);
    electron.app.emit("second-instance", {}, [...args, "--open-web-link", "--other", "--"], profile.path);
    await setImmediate();
    Assert.areEqual(2, electron.windows.length);
    Assert.isNull(await OpenPathTests.takeAsync(electron, 2, true));
  }

  @TestMethod
  public async offersTheWaitingLinkAgainWhenThePersonCancelsQuit(): Promise<void> {
    await using profile = await TemporaryFolderFixture.createAsync();
    const connection = new FakeRuntimeConnection();
    connection.answers.set("desktop.work", Response.success("r", { descriptions: ["Indexing the project"], sequence: 1 }));
    connection.answers.set("desktop.stop", Response.failure("r", new Failure(FailureCode.Conflict, "Busy", { descriptions: ["Indexing the project"] })));
    const electron = new FakeElectron();
    electron.browser = { moduleId: "browser", defaultsAsync: () => Promise.resolve([false, false]), listen: () => undefined };
    const process = new FakeMainProcessEnvironment("linux", ["sample", "app", `--user-data-dir=${profile.path}`]);
    await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(connection), electron, new FakeDeviceIdentity(), process);
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "linux", window);
    electron.app.quit();
    await MainProcessStartFixture.answerSaveAsync(electron, "linux", window, 1);
    await Condition.waitAsync(() => window.webContents.sent.some(t => t[0] === "desktop:quitQuestion"));
    const notices = (): number => window.webContents.sent.filter(t => t[0] === "desktop:browserLinksWaiting").length;
    const before = notices();
    const address = "https://example.test/during-quit";
    const writer = new BrowserLinks(profile.path, () => Assert.isTrue(false));
    Assert.isTrue(writer.keep(address));
    electron.app.emit("second-instance", {}, ["sample", "--open-web-link", "--", address], profile.path);
    const event = MainProcessStartFixture.trustedEvent("linux", 1);
    const take = (): string => JSON.stringify(electron.ipcMain.invoke("desktop:takeBrowserLinks", event, "browser"));
    Assert.areEqual("[]", take());
    Assert.areEqual(before, notices());
    electron.ipcMain.invoke("desktop:quitAnswer", event, "Cancel");
    await setImmediate();
    Assert.isTrue(notices() > before);
    Assert.areEqual(JSON.stringify([{ address, isStartup: false }]), take());
    Assert.areEqual("[]", take());
  }

  @TestMethod
  public async leavesLinksReceivedDuringQuitForTheNextLaunch(): Promise<void> {
    await using profile = await TemporaryFolderFixture.createAsync();
    const args = [OpenPathTests.ELECTRON, OpenPathTests.APP, `--user-data-dir=${profile.path}`];
    const start = async (): Promise<FakeElectron> => {
      const electron = new FakeElectron();
      electron.browser = { moduleId: "browser", defaultsAsync: () => Promise.resolve([false, false]), listen: () => undefined };
      const process = new FakeMainProcessEnvironment("linux", args);
      await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), electron, new FakeDeviceIdentity(), process);
      return electron;
    };
    const take = (app: FakeElectron): string => JSON.stringify(app.ipcMain.invoke("desktop:takeBrowserLinks", MainProcessStartFixture.trustedEvent("linux", 1), "browser"));
    const first = await start();
    const window = MainProcessStartFixture.firstWindow(first);
    await MainProcessStartFixture.showAsync(first, "linux", window);
    first.app.quit();
    const address = "https://example.test/after-quit";
    const writer = new BrowserLinks(profile.path, () => Assert.isTrue(false));
    Assert.isTrue(writer.keep(address));
    first.app.emit("second-instance", {}, ["sample", "--open-web-link", "--", address], profile.path);
    Assert.areEqual("[]", take(first));
    await MainProcessStartFixture.answerSaveAsync(first, "linux", window, 1);
    await Condition.waitAsync(() => window.isGone);
    const next = await start();
    Assert.areEqual(JSON.stringify([{ address, isStartup: false }]), take(next));
    Assert.areEqual("[]", take(next));
  }

  @TestMethod
  public async deliversALinkLeftAtQuitBeforeTheLinkThatStartsTheApp(): Promise<void> {
    await using profile = await TemporaryFolderFixture.createAsync();
    const pending = resolve(profile.path, "pending-links");
    await mkdir(pending);
    const earlier = "https://example.test/earlier";
    const launch = "https://example.test/launch";
    await writeFile(resolve(pending, "1000000000000-earlier.link"), earlier);
    const links = new BrowserLinks(profile.path, () => Assert.isTrue(false));
    Assert.isTrue(links.keep(launch, true));
    Assert.areEqual(JSON.stringify([{ address: earlier, isStartup: false }, { address: launch, isStartup: true }]), JSON.stringify(links.take()));
    Assert.areEqual(0, links.take().length);
  }

  @TestMethod
  public async givesEachPublishedLinkOnceToTheLastBrowserWindowOnly(): Promise<void> {
    await using profile = await TemporaryFolderFixture.createAsync();
    const url = "http://localhost:9000/";
    const second = "https://example.test/second";
    const process = new FakeMainProcessEnvironment("linux", [OpenPathTests.ELECTRON, OpenPathTests.APP, `--user-data-dir=${profile.path}`, "--open-web-link", "--", url, second]);
    const electron = new FakeElectron();
    electron.browser = { moduleId: "browser", defaultsAsync: () => Promise.resolve([true, false]), listen: () => undefined };
    await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), electron, new FakeDeviceIdentity(), process, new FakeDeviceFiles(), undefined, null, true);
    const take = (window: number, moduleId: string): unknown =>
      electron.ipcMain.invoke("desktop:takeBrowserLinks", MainProcessStartFixture.trustedEvent("linux", window), moduleId);
    Assert.isNull(await OpenPathTests.takeAsync(electron, 1, true));
    Assert.areEqual(JSON.stringify([{ address: url, isStartup: true }, { address: second, isStartup: false }]), JSON.stringify(take(1, "browser")));
    const event = MainProcessStartFixture.trustedEvent("linux", 1);
    Assert.isNull(electron.ipcMain.invoke("desktop:browserDefaults", event, "other", true));
    Assert.isNull(electron.ipcMain.invoke("desktop:browserDefaults", event, "browser", "yes"));
    Assert.areEqual("[true,false]", JSON.stringify(await electron.ipcMain.invoke("desktop:browserDefaults", event, "browser", false)));

    electron.app.emit("second-instance", {}, [OpenPathTests.ELECTRON, OpenPathTests.APP], profile.path);
    await Condition.waitAsync(() => electron.windows.length === 2);
    const active = electron.windows.at(-1);
    const notices = (): number | undefined => active?.webContents.sent.filter(t => t[0] === "desktop:browserLinksWaiting").length;
    const beforeFocus = notices() ?? 0;
    active?.gainFocus();
    Assert.areEqual(beforeFocus + 1, notices());
    const writer = new BrowserLinks(profile.path, () => Assert.isTrue(false));
    Assert.isFalse(writer.keep("file:///a"));
    Assert.isTrue(writer.keep(url));
    Assert.isTrue(writer.keep(url));
    electron.app.emit("second-instance", {}, ["sample", "--open-web-link", "--other", "--", url], profile.path);

    Assert.areEqual(2, electron.windows.length);
    Assert.areEqual("[]", JSON.stringify(take(1, "browser")));
    Assert.areEqual("[]", JSON.stringify(take(2, "another")));
    Assert.areEqual("[]", JSON.stringify(await electron.ipcMain.invoke("desktop:takeBrowserLinks", { sender: { id: 2 }, senderFrame: null }, "browser")));
    Assert.areEqual(JSON.stringify([{ address: url, isStartup: false }, { address: url, isStartup: false }]), JSON.stringify(take(2, "browser")));
    Assert.areEqual("[]", JSON.stringify(take(2, "browser")));
  }

  @TestMethod
  public async handsAWebPageFileToTheBrowserInsteadOfOpeningAWindowForIt(): Promise<void> {
    await using profile = await TemporaryFolderFixture.createAsync();
    const [first, second] = [resolve(OpenPathTests.FOLDER, "page one.html"), resolve(OpenPathTests.FOLDER, "two.xhtml")];
    const app = [OpenPathTests.ELECTRON, OpenPathTests.APP, `--user-data-dir=${profile.path}`];
    const electron = new FakeElectron();
    electron.browser = { moduleId: "browser", defaultsAsync: () => Promise.resolve([true, false]), listen: () => undefined };
    await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), electron, new FakeDeviceIdentity(),
      new FakeMainProcessEnvironment("linux", [...app, first]), new FakeDeviceFiles(), undefined, null, true);
    const take = (): string => JSON.stringify(electron.ipcMain.invoke("desktop:takeBrowserLinks", MainProcessStartFixture.trustedEvent("linux", 1), "browser"));

    const initial = take();
    Assert.isTrue(/^\[\{"address":"file:\/\/\/page%20one.html","isStartup":true,"instance":"[a-f0-9-]{36}"\}\]$/.test(initial));
    Assert.isNull(await OpenPathTests.takeAsync(electron, 1, true));
    const next = new BrowserLinks(profile.path, () => Assert.isTrue(false));
    Assert.isTrue(next.keep(second));
    Assert.areEqual("[]", take());
    electron.app.emit("second-instance", {}, [...app, "two.xhtml"], OpenPathTests.FOLDER, { files: next.files });

    Assert.isTrue(take().startsWith('[{"address":"file:///two.xhtml","isStartup":false,"instance":"'));
    Assert.areEqual("[]", take());
    Assert.areEqual(1, electron.windows.length);
    electron.app.emit("second-instance", {}, [...app, "two.xhtml"], OpenPathTests.FOLDER);
    Assert.areEqual(1, electron.windows.length);
    Assert.areEqual("[]", take());
    electron.app.emit("second-instance", {}, [...app, "notes.txt"], OpenPathTests.FOLDER);
    await Condition.waitAsync(() => electron.windows.length === 2);
    Assert.areEqual(resolve(OpenPathTests.FOLDER, "notes.txt"), await OpenPathTests.takeAsync(electron, 2, true));
  }

  @TestMethod
  public async opensNoWindowForAWebPageFileThatMacOsHandsToABrowser(): Promise<void> {
    await using profile = await TemporaryFolderFixture.createAsync();
    const file = resolve(OpenPathTests.FOLDER, "page.htm");
    const electron = new FakeElectron();
    let receive = (_address: string): void => undefined;
    electron.browser = { moduleId: "browser", defaultsAsync: () => Promise.resolve([true, false]), listen: listener => {
      receive = listener;
    } };
    await MainProcessStartFixture.startReadyAsync("darwin", new FakeRuntimeLauncher(), electron, new FakeDeviceIdentity(),
      new FakeMainProcessEnvironment("darwin", [OpenPathTests.ELECTRON, OpenPathTests.APP, `--user-data-dir=${profile.path}`]), new FakeDeviceFiles(), undefined, null, true);

    receive(file);
    electron.app.emit("open-file", new FakePreventableEvent(), file);

    Assert.areEqual(1, electron.windows.length);
    const links = electron.ipcMain.invoke("desktop:takeBrowserLinks", MainProcessStartFixture.trustedEvent("darwin", 1), "browser");
    Assert.isTrue(JSON.stringify(links).startsWith('[{"address":"file:///page.htm","isStartup":false,"instance":"'));
  }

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
