/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { renameSync, rmdirSync } from "node:fs";
import { mkdir, readdir, readFile, realpath, rm, rmdir, statfs, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewDeclaration, WebViewDownloadAction, WebViewDownloads } from "@noldova/desktop.protocol";
import { FolderCreation } from "@noldova/desktop.runtime";

import type { IWebViewDownloadFiles } from "../../src/interfaces/i-web-view-download-files.js";
import { Resources } from "../../src/resources.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { FakeDeviceIdentity } from "../fixtures/fake-device-identity.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import { FakeProgramHost } from "../fixtures/fake-program-host.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";
import { FakeWebViewDownloadItem } from "../fixtures/fake-web-view-download-item.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { WebViewDownloadsFixture } from "../fixtures/web-view-downloads.fixture.js";
import { WebViewMenuParamsFixture } from "../fixtures/web-view-menu-params.fixture.js";

@TestClass
export class WebViewDownloadRegistryTests {
  private static readonly PARTITION: string = "persist:browser.workspace-1";
  private static readonly UNMARKED: string = process.platform === "darwin" ? "linux" : process.platform;
  private static platform: string = WebViewDownloadRegistryTests.UNMARKED;

  @TestMethod
  public async savesToTheDownloadsFolderUnderAFreeNameAndReportsItsProgressAndItsEnd(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async (electron, folder) => {
      await writeFile(join(folder, "report.pdf"), "taken");
      const item = new FakeWebViewDownloadItem();
      const second = new FakeWebViewDownloadItem();

      const prevented = [WebViewDownloadRegistryTests.download(electron, item), WebViewDownloadRegistryTests.download(electron, second)];
      const paths = [item.getSavePath(), second.getSavePath()];
      item.receive(10);
      electron.webViews.time += 249;
      item.receive(20);
      electron.webViews.time += 1;
      item.receive(30);
      item.receive(100);
      const [running] = await WebViewDownloadRegistryTests.listAsync(electron);
      await writeFile(join(folder, "report (1).pdf"), "another program's");
      await WebViewDownloadRegistryTests.completeAsync(electron, item, "1", "first");
      await WebViewDownloadRegistryTests.completeAsync(electron, second, "2", "second");
      const [listed] = await WebViewDownloadRegistryTests.listAsync(electron);
      const path = join(folder, "report (2).pdf");
      const names = ["report.pdf", "report (1).pdf", "report (2).pdf", "report (3).pdf"];
      const contents = await Promise.all(names.map(t => readFile(join(folder, t), "utf8")));
      await Condition.waitAsync(async () => (await readdir(folder)).length === names.length);

      Assert.areEqual("false,false", prevented.join(","));
      Assert.areEqual("report.pdf,report.pdf", paths.map(t => basename(t)).join(","));
      Assert.areEqual([folder, folder].join(","), paths.map(t => dirname(dirname(t))).join(","));
      Assert.isTrue(paths[0] !== paths[1]);
      Assert.areEqual("Progressing report.pdf false",
        `${String(running?.["state"])} ${String(running?.["name"])} ${String(Object.hasOwn(running ?? {}, "path"))}`);
      Assert.areEqual("taken,another program's,first,second", contents.join(","));
      Assert.areEqual("Progressing 0,Progressing 30,Completed 100", WebViewDownloadRegistryTests.reports(electron, "1").join(","));
      Assert.areEqual(JSON.stringify({ id: "1", view: "1", address: "https://example.com/report.pdf", name: "report (2).pdf", path,
        type: "application/pdf", received: 100, total: 100, canResume: true, state: "Completed" }), JSON.stringify(listed));
    });
  }

  @TestMethod
  public async reportsTheLastProgressOfADownloadThatStallsButNoneOnceItEndedOrItsWindowClosed(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async electron => {
      const [stalled, ended, left] = [new FakeWebViewDownloadItem(), new FakeWebViewDownloadItem("b.pdf"), new FakeWebViewDownloadItem("c.pdf")];
      for (const started of [stalled, ended, left])
        WebViewDownloadRegistryTests.download(electron, started);
      await writeFile(ended.getSavePath(), "part");
      electron.webViews.time += 50;
      for (const item of [stalled, ended]) {
        item.receive(10);
        item.receive(40);
      }
      ended.finish("cancelled");
      const waits = electron.webViews.clock.waits.slice(-2);
      electron.webViews.time += 200;
      electron.webViews.clock.advance(200);
      await FakeProgramHost.settleAsync();
      const reports = [WebViewDownloadRegistryTests.reports(electron, "1"), WebViewDownloadRegistryTests.reports(electron, "2")];
      left.receive(10);
      left.receive(20);
      const window = MainProcessStartFixture.firstWindow(electron);
      const sent = window.webContents.sent.length;
      window.destroy();
      electron.webViews.clock.advance(250);
      await FakeProgramHost.settleAsync();

      Assert.areEqual("200,200", waits.join(","));
      Assert.areEqual("Progressing 0,Progressing 40|Progressing 0,Cancelled 40", reports.map(t => t.join(",")).join("|"));
      Assert.isFalse(window.webContents.sent.slice(sent).some(t => t[0] === "desktop:webViewEvent" && JSON.stringify(t[1]).includes("\"received\":20")));
    });
  }

  @TestMethod
  public async asksWhereToSaveInTheDownloadsFolderAndCancelsWhenTheDialogIsDismissed(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("Ask", async (electron, folder) => {
      const item = new FakeWebViewDownloadItem("../nested/report.pdf");
      const unnamed = new FakeWebViewDownloadItem(" ");

      const isPrevented = WebViewDownloadRegistryTests.download(electron, item);
      const isSecondPrevented = WebViewDownloadRegistryTests.download(electron, new FakeWebViewDownloadItem());
      const path = item.getSavePath();
      item.finish("cancelled");
      const areLaterPrevented = [WebViewDownloadRegistryTests.download(electron, unnamed)];
      unnamed.setSavePath(join(folder, "download"));
      electron.webViews.views[0]?.contents.inputInPage("mouseDown");
      areLaterPrevented.push(WebViewDownloadRegistryTests.download(electron, new FakeWebViewDownloadItem("last.pdf")));
      const asked = [item.defaultPath, unnamed.defaultPath, path];
      const listed = await WebViewDownloadRegistryTests.listAsync(electron);

      Assert.isFalse(isPrevented);
      Assert.isTrue(isSecondPrevented);
      Assert.areEqual("false,false", areLaterPrevented.join(","));
      Assert.areEqual(JSON.stringify([join(folder, "report.pdf"), join(folder, "download"), String.empty]), JSON.stringify(asked));
      Assert.areEqual("Progressing 0,Cancelled 0", WebViewDownloadRegistryTests.reports(electron, "1").join(","));
      Assert.areEqual("report.pdf,download,last.pdf", listed.map(t => t["name"]).join(","));
      Assert.areEqual("false,true,false", listed.map(t => Object.hasOwn(t, "path")).join(","));
    });
  }

  @TestMethod
  public async asksWhereToSaveAPictureThePersonSavesAlsoWhereFilesAreSavedUnaskedAndRefusesAnotherKindOfFile(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async (electron, folder) => {
      const address = "https://example.com/picture";
      const saveAsync = (name: string, type: string): Promise<readonly [boolean, FakeWebViewDownloadItem]> => WebViewDownloadRegistryTests.savePictureAsync(electron, address, name, type);

      const [isRefused, picture] = await saveAsync("photo.php", "image/webp");
      const [listed] = await WebViewDownloadRegistryTests.listAsync(electron);
      picture.finish("cancelled");
      const [isPageRefused] = await saveAsync("sign-in.html", "text/html");
      const own = new FakeWebViewDownloadItem("photo.webp", "image/webp", [address]);
      const isPagesOwnRefused = WebViewDownloadRegistryTests.download(electron, own);

      Assert.areEqual("false,true,false", [isRefused, isPageRefused, isPagesOwnRefused].join(","));
      Assert.areEqual(join(folder, "photo.webp"), picture.defaultPath);
      Assert.areEqual("photo.webp https://cdn.example/photo.php", `${String(listed?.["name"])} ${String(listed?.["address"])}`);
      Assert.areEqual("photo.webp", basename(own.getSavePath()));
      Assert.isNull(own.defaultPath);
      const [, refused, last] = await WebViewDownloadRegistryTests.listAsync(electron);
      Assert.areEqual("sign-in.html Failed The site didn't answer with a picture.", ["name", "state", "reason"].map(t => String(refused?.[t])).join(" "));
      Assert.areEqual("photo.webp", String(last?.["name"]));
    });
  }

  @TestMethod
  public async refusesASecondSavedPictureWhileTheFirstOnesDialogIsOpenAndTakesOneAfterIt(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async (electron, folder) => {
      const refusals = (): number => WebViewDownloadRegistryTests.events(electron).filter(t => t["kind"] === "RequestRefused").length;
      const saveAsync = (name: string): Promise<readonly [boolean, FakeWebViewDownloadItem]> =>
        WebViewDownloadRegistryTests.savePictureAsync(electron, `https://example.com/${name}`, name, "image/png");

      const [isFirstRefused, first] = await saveAsync("first.png");
      const before = refusals();
      const [isSecondRefused, second] = await saveAsync("second.png");
      const told = refusals() - before;
      const listed = await WebViewDownloadRegistryTests.listAsync(electron);
      first.setSavePath(join(folder, "first.png"));
      const [isThirdRefused, third] = await saveAsync("third.png");

      Assert.areEqual("false,true,false", [isFirstRefused, isSecondRefused, isThirdRefused].join(","));
      Assert.areEqual(1, told);
      Assert.areEqual("first.png", listed.map(t => String(t["name"])).join(","));
      Assert.isNull(second.defaultPath);
      Assert.areEqual(join(folder, "third.png"), third.defaultPath);
    });
  }

  @TestMethod
  public async asksWithoutAFolderAndRefusesToSaveUnaskedWhileTheDownloadsFolderIsUnknown(): Promise<void> {
    for (const [downloads, expected] of [["Ask", "false report.pdf 1"], ["ToDownloads", "true null 0"]] as const)
      await WebViewDownloadRegistryTests.runAsync(downloads, async (electron, _folder, process) => {
        electron.app.downloads = null;
        const item = new FakeWebViewDownloadItem();

        const isPrevented = WebViewDownloadRegistryTests.download(electron, item);

        Assert.areEqual(expected, `${String(isPrevented)} ${String(item.defaultPath)} ${(await WebViewDownloadRegistryTests.listAsync(electron)).length}`);
        Assert.isTrue(process.errors.includes("The Downloads folder could not be found for a web view's download: Error: Failed to get 'downloads' path"));
      });
  }

  @TestMethod
  @TestData("Refuse")
  @TestData(undefined)
  public async refusesADownloadUnlessTheModuleChoseOtherwise(downloads: string | undefined): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync(downloads, async electron => {
      const prevented = [WebViewDownloadRegistryTests.download(electron, new FakeWebViewDownloadItem()),
        electron.webViews.session(WebViewDownloadRegistryTests.PARTITION).download(new FakeWebViewDownloadItem(), null)];

      Assert.areEqual("true,true", prevented.join(","));
      Assert.areEqual("RequestRefused", WebViewDownloadRegistryTests.events(electron).map(t => t["kind"])
        .filter(t => t === "RequestRefused" || t === "Download").join(","));
      Assert.areEqual(0, (await WebViewDownloadRegistryTests.listAsync(electron)).length);
    });
  }

  @TestMethod
  public async opensNoViewForAnUnknownChoice(): Promise<void> {
    const electron = await WebViewDownloadRegistryTests.startAsync(new FakeMainProcessEnvironment("linux"));

    const answer = await WebViewDownloadRegistryTests.invokeAsync(electron, "desktop:webViewOpen", "browser", { name: "browser.pane" },
      "workspace-1", null, { choice: "Anywhere", waitsWithoutPress: false, needsPermit: false });

    Assert.isNull(answer);
  }

  @TestMethod
  public async pausesResumesAndCancelsOnlyWhatCanBe(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async electron => {
      const item = new FakeWebViewDownloadItem();
      WebViewDownloadRegistryTests.download(electron, item);
      const act = (action: string): Promise<unknown> => WebViewDownloadRegistryTests.actAsync(electron, "1", action);

      const early = [await act("Resume"), await act("Open"), await act("ShowInFolder"), await act("Erase")];
      const paused = [await act("Pause"), await act("Pause")];
      item.isResumable = false;
      const stuck = await act("Resume");
      item.isResumable = true;
      const resumed = await act("Resume");
      item.interrupt();
      const recovered = await act("Resume");
      const cancelled = [await act("Cancel"), await act("Cancel"), await act("Pause")];

      Assert.areEqual("false,false,false,false|true,false|false|true|true|true,false,false",
        [early.join(","), paused.join(","), String(stuck), String(resumed), String(recovered), cancelled.join(",")].join("|"));
      Assert.areEqual("Progressing 0,Paused 0,Progressing 0,Paused 0,Progressing 0,Cancelled 0", WebViewDownloadRegistryTests.reports(electron, "1").join(","));
    });
  }

  @TestMethod
  public async saysWhyADownloadFailed(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async electron => {
      const item = new FakeWebViewDownloadItem();
      WebViewDownloadRegistryTests.download(electron, item);

      item.finish("interrupted");
      await WebViewDownloadRegistryTests.settledAsync(electron, "1");
      const [listed] = await WebViewDownloadRegistryTests.listAsync(electron);

      Assert.areEqual("Failed Stopped The download was interrupted.", ["state", "failure", "reason"].map(t => listed?.[t]).join(" "));
    });
  }

  @TestMethod
  public async opensAndShowsACompletedDownloadButOpensNoProgram(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async (electron, folder) => {
      const [item, program] = [new FakeWebViewDownloadItem(), new FakeWebViewDownloadItem("setup.exe")];
      WebViewDownloadRegistryTests.download(electron, item);
      WebViewDownloadRegistryTests.download(electron, program);
      await WebViewDownloadRegistryTests.completeAsync(electron, item, "1");
      await WebViewDownloadRegistryTests.completeAsync(electron, program, "2");
      const act = (id: string, action: string): Promise<unknown> => WebViewDownloadRegistryTests.actAsync(electron, id, action);

      const answers = [await act("1", "Open"), await act("1", "ShowInFolder"), await act("2", "Open"), await act("2", "ShowInFolder")];

      Assert.areEqual("true,true,false,true", answers.join(","));
      Assert.areEqual(JSON.stringify([join(folder, "report.pdf")]), JSON.stringify(electron.shell.opened));
      Assert.areEqual(JSON.stringify([join(folder, "report.pdf"), join(folder, "setup.exe")]), JSON.stringify(electron.shell.shownFiles));
    });
  }

  @TestMethod
  public async keepsADownloadFromAnotherModuleAndFromAPageThatIsNotTheWindows(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async electron => {
      const item = new FakeWebViewDownloadItem();
      WebViewDownloadRegistryTests.download(electron, item);
      const untrusted = { sender: { id: 1 }, senderFrame: null };

      const answers = [
        await WebViewDownloadRegistryTests.invokeAsync(electron, "desktop:webViewDownloadAct", "notes", "1", "Cancel"),
        await WebViewDownloadRegistryTests.invokeAsync(electron, "desktop:webViewDownloadAct", "browser", "2", "Cancel"),
        await electron.ipcMain.invoke("desktop:webViewDownloadAct", untrusted, "browser", "1", "Cancel"),
        await electron.ipcMain.invoke("desktop:webViewDownloads", untrusted, "browser")
      ];

      Assert.areEqual(JSON.stringify([false, false, false, null]), JSON.stringify(answers));
      Assert.areEqual(0, (await WebViewDownloadRegistryTests.listAsync(electron, "notes")).length);
      Assert.areEqual("progressing", item.getState());
    });
  }

  @TestMethod
  public async continuesAfterItsViewClosesAndCancelsWhenItsWindowCloses(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async (electron, folder) => {
      const [item, done] = [new FakeWebViewDownloadItem(), new FakeWebViewDownloadItem()];
      WebViewDownloadRegistryTests.download(electron, item);
      WebViewDownloadRegistryTests.download(electron, done);
      await writeFile(item.getSavePath(), "part");
      await WebViewDownloadRegistryTests.completeAsync(electron, done, "2");

      electron.ipcMain.send("desktop:webViewClose", MainProcessStartFixture.trustedEvent(WebViewDownloadRegistryTests.platform), "browser", "1");
      electron.webViews.time += 250;
      item.receive(50);
      const reports = WebViewDownloadRegistryTests.reports(electron, "1");
      const listed = (await WebViewDownloadRegistryTests.listAsync(electron)).map(t => t["state"]);
      MainProcessStartFixture.firstWindow(electron).destroy();
      await Condition.waitAsync(async () => (await readdir(folder)).join(",") === "report.pdf");

      Assert.areEqual("Progressing 0,Progressing 50", reports.join(","));
      Assert.areEqual("Progressing,Completed", listed.join(","));
      Assert.throws(() => item.getState(), TypeError);
    });
  }

  @TestMethod
  public async cancelsWhatStillRunsWhenTheAppQuits(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async (electron, folder) => {
      const item = new FakeWebViewDownloadItem();
      WebViewDownloadRegistryTests.download(electron, item);
      await writeFile(item.getSavePath(), "part");
      const window = MainProcessStartFixture.firstWindow(electron);
      await MainProcessStartFixture.showAsync(electron, WebViewDownloadRegistryTests.platform, window);

      electron.app.quit();
      await MainProcessStartFixture.answerSaveAsync(electron, WebViewDownloadRegistryTests.platform, window, 1);
      await Condition.waitAsync(() => window.isGone);
      await Condition.waitAsync(async () => (await readdir(folder)).length === 0);

      Assert.areEqual("Progressing 0,Cancelled 0", WebViewDownloadRegistryTests.reports(electron, "1").join(","));
    });
  }

  @TestMethod
  public async startsThreeDownloadsInARowUntilThePersonsNextInputAndFiveASecond(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async electron => {
      const contents = electron.webViews.views[0]?.contents;
      const prevented = (count: number): string => Array.from({ length: count },
        () => WebViewDownloadRegistryTests.download(electron, new FakeWebViewDownloadItem()) ? "refused" : "taken").join(",");

      const unpressed = prevented(4);
      electron.webViews.time += 1000;
      const later = prevented(1);
      const pressed: string[] = [];
      for (let press = 0; press < 6; press += 1) {
        contents?.inputInPage("mouseDown");
        pressed.push(prevented(1));
      }
      electron.webViews.time += 1000;
      const nextSecond = prevented(1);
      electron.webViews.time += 5001;
      const afterInput = prevented(4);

      Assert.areEqual("taken,taken,taken,refused", unpressed);
      Assert.areEqual("refused", later);
      Assert.areEqual("taken,taken,taken,taken,taken,refused", pressed.join(","));
      Assert.areEqual("taken", nextSecond);
      Assert.areEqual("refused,refused,refused,refused", afterInput);
      Assert.isTrue(WebViewDownloadRegistryTests.events(electron).some(t => t["kind"] === "RequestRefused"));
    });
  }

  @TestMethod
  public async cutsANameOver255BytesBeforeItsExtensionAndItsCopyNumber(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async (electron, folder) => {
      const names = [`${"語".repeat(90)}.pdf`, `${"語".repeat(90)}.pdf`, `${"a".repeat(250)}.${"b".repeat(40)}`];
      const items = names.map(t => new FakeWebViewDownloadItem(t));
      for (const item of items)
        WebViewDownloadRegistryTests.download(electron, item);
      const saved = items.map(t => basename(t.getSavePath()));
      for (const [index, item] of items.slice(0, 2).entries())
        await WebViewDownloadRegistryTests.completeAsync(electron, item, String(index + 1));
      const listed = await WebViewDownloadRegistryTests.listAsync(electron);

      Assert.areEqual([`${"語".repeat(83)}.pdf`, `${"語".repeat(83)}.pdf`, `${"a".repeat(250)}.bbbb`].join("|"), saved.join("|"));
      Assert.areEqual([`${"語".repeat(83)}.pdf`, `${"語".repeat(82)} (1).pdf`].map(t => join(folder, t)).join("|"),
        listed.slice(0, 2).map(t => t["path"]).join("|"));
    });
  }

  @TestMethod
  public async saysADownloadIsCompletedInItsListAndEventsOnlyOnceMacsMarkIsWrittenAndItsFileIsInPlace(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async (electron, folder, environment) => {
      const [item, unmarked, cancelled] = [new FakeWebViewDownloadItem(), new FakeWebViewDownloadItem("b.pdf"), new FakeWebViewDownloadItem("c.pdf")];
      for (const started of [item, unmarked, cancelled])
        WebViewDownloadRegistryTests.download(electron, started);
      cancelled.finish("cancelled");
      const [path, unmarkedPath] = [item.getSavePath(), unmarked.getSavePath()];
      await writeFile(path, "saved");
      await writeFile(unmarkedPath, "saved");
      const runs = environment.programs.runs.length;
      const act = (action: string): Promise<unknown> => WebViewDownloadRegistryTests.actAsync(electron, "1", action);

      item.finish("completed");
      const early = [await act("ShowInFolder"), await act("Open"), await act("Pause"), await act("Cancel")];
      const [marking] = await WebViewDownloadRegistryTests.listAsync(electron);
      const earlyReports = WebViewDownloadRegistryTests.reports(electron, "1").join(",");
      const isEarlyInPlace = (await readdir(folder)).includes("report.pdf");
      const run = environment.programs.runs[runs];
      await environment.programs.answerAsync(String.empty);
      await WebViewDownloadRegistryTests.settledAsync(electron, "1");
      const [marked] = await WebViewDownloadRegistryTests.listAsync(electron);
      unmarked.finish("completed");
      await Condition.waitAsync(() => environment.programs.runs.length === runs + 2);
      await environment.programs.failAsync();
      await WebViewDownloadRegistryTests.settledAsync(electron, "2");

      Assert.areEqual("false,false,false,false", early.join(","));
      Assert.areEqual("Progressing false", `${String(marking?.["state"])} ${String(Object.hasOwn(marking ?? {}, "path"))}`);
      Assert.areEqual("Progressing 0 false", `${earlyReports} ${String(isEarlyInPlace)}`);
      Assert.areEqual(`Completed ${join(folder, "report.pdf")}`, `${String(marked?.["state"])} ${String(marked?.["path"])}`);
      Assert.areEqual(runs + 2, environment.programs.runs.length);
      Assert.areEqual(`/usr/bin/xattr -w com.apple.quarantine|${path}`, `${run?.file} ${run?.programArguments.slice(0, 2).join(" ")}|${run?.programArguments[3]}`);
      Assert.isTrue(/^0081;[0-9a-f]{8};[^;]+;$/.test(run?.programArguments[2] ?? String.empty), run?.programArguments[2]);
      Assert.areEqual("Progressing 0,Completed 0", WebViewDownloadRegistryTests.reports(electron, "1").join(","));
      Assert.areEqual("Progressing 0,Completed 0", WebViewDownloadRegistryTests.reports(electron, "2").join(","));
      Assert.areEqual("Progressing 0,Cancelled 0", WebViewDownloadRegistryTests.reports(electron, "3").join(","));
      Assert.isTrue(environment.errors.includes("A web view's download was saved without the mark that it's from the web: Error: "));
    }, "darwin");
  }

  @TestMethod
  public async putsNoFileInTheDownloadsFolderOnceItsWindowClosedWhileMacsMarkIsWritten(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async (electron, folder, environment) => {
      const item = new FakeWebViewDownloadItem();
      WebViewDownloadRegistryTests.download(electron, item);
      await writeFile(item.getSavePath(), "saved");
      item.finish("completed");

      MainProcessStartFixture.firstWindow(electron).destroy();
      const whileMarking = await readdir(folder);
      await environment.programs.answerAsync(String.empty);
      await Condition.waitAsync(async () => (await readdir(folder)).length === 0);

      Assert.areEqual("true", whileMarking.map(t => t.startsWith(".download-")).join(","));
      Assert.isFalse(environment.errors.includes("could not be saved"));
    }, "darwin");
  }

  @TestMethod
  public async marksTheFileThePersonChoseOnMacBeforeItSaysItIsCompleted(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("Ask", async (electron, folder, environment) => {
      const item = new FakeWebViewDownloadItem();
      WebViewDownloadRegistryTests.download(electron, item);
      const path = join(folder, "chosen.pdf");
      item.setSavePath(path);

      item.finish("completed");
      const [marking] = await WebViewDownloadRegistryTests.listAsync(electron);
      const run = environment.programs.runs.at(-1);
      await environment.programs.answerAsync(String.empty);
      await WebViewDownloadRegistryTests.settledAsync(electron, "1");
      const [marked] = await WebViewDownloadRegistryTests.listAsync(electron);

      Assert.areEqual(path, run?.programArguments[3]);
      Assert.areEqual(`Progressing|Completed ${path}`, `${String(marking?.["state"])}|${String(marked?.["state"])} ${String(marked?.["path"])}`);
    }, "darwin");
  }

  @TestMethod
  public async failsADownloadWhoseFileCannotBePutInTheDownloadsFolder(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async (electron, folder, environment) => {
      const item = new FakeWebViewDownloadItem();
      WebViewDownloadRegistryTests.download(electron, item);

      item.finish("completed");
      await WebViewDownloadRegistryTests.settledAsync(electron, "1");
      const [listed] = await WebViewDownloadRegistryTests.listAsync(electron);
      await Condition.waitAsync(async () => (await readdir(folder)).length === 0);

      Assert.areEqual("Failed The download couldn't be saved in the downloads folder. false",
        `${String(listed?.["state"])} ${String(listed?.["reason"])} ${String(Object.hasOwn(listed ?? {}, "path"))}`);
      Assert.areEqual("Progressing 0,Failed 0", WebViewDownloadRegistryTests.reports(electron, "1").join(","));
      Assert.isTrue(environment.errors.includes("A web view's download could not be saved in the Downloads folder: Error: ENOENT"));
    });
  }

  @TestMethod
  public async refusesADownloadWhenTheDownloadsFolderCannotHoldIt(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async (electron, folder, environment) => {
      const file = join(folder, "file");
      await writeFile(file, "kept");
      electron.app.downloads = file;

      const isPrevented = WebViewDownloadRegistryTests.download(electron, new FakeWebViewDownloadItem());

      Assert.isTrue(isPrevented);
      Assert.areEqual("kept", await readFile(file, "utf8"));
      Assert.isTrue(environment.errors.includes("A web view's download could not be saved in the Downloads folder: Error: "));
    });
  }

  @TestMethod
  public async removesAFolderItCouldNotRemoveBeforeWhenTheAppQuitsAndLogsTheOneItLeaves(): Promise<void> {
    const refused = (): never => {
      throw new Error("EBUSY");
    };
    for (const [rmdirSyncNow, left, expected] of [[rmdirSync, 0, 1], [refused, 1, 2]] as const) {
      const folder = await realpath(await FolderCreation.createTemporaryAsync("desktop-main-process-"));
      try {
        const downloads = new WebViewDownloadsFixture(folder, { rmdir: () => Promise.reject(new Error("EBUSY")), rmdirSync: rmdirSyncNow });
        const { logged, registry } = downloads;
        const item = new FakeWebViewDownloadItem();
        downloads.start(item);
        item.finish("cancelled");
        await Condition.waitAsync(() => logged.length === 1);
        const before = (await readdir(folder)).length;

        registry.release();

        Assert.areEqual(`1 ${left}`, `${before} ${(await readdir(folder)).length}`);
        Assert.areEqual(expected, logged.length);
        Assert.isTrue(logged.every(t => t === "A web view's download left its temporary folder in the Downloads folder: Error: EBUSY"));
      }
      finally {
        await rm(folder, { recursive: true, force: true });
      }
    }
  }

  @TestMethod
  public async saysWhereADownloadIsKeptWhenItsMoveFailsAndKeepsItWhenTheAppQuits(): Promise<void> {
    await WebViewDownloadRegistryTests.withFilesAsync(WebViewDownloadRegistryTests.failingMoves(new Error("ENOSPC")), async (downloads, folder) => {
      const { logged, registry, shell } = downloads;
      const item = new FakeWebViewDownloadItem();
      downloads.start(item);
      const path = item.getSavePath();
      await writeFile(path, "downloaded");

      item.finish("completed");
      await Condition.waitAsync(async () => logged.length === 2 && (await readdir(folder)).length === 1);
      const listed = downloads.find("1");
      const isShown = await downloads.actAsync("1", WebViewDownloadAction.ShowInFolder);
      registry.release();

      Assert.areEqual(`Failed Kept ${path} The download couldn't be saved in the downloads folder. It's kept at ${path}`,
        ["state", "failure", "path", "reason"].map(t => listed[t]).join(" "));
      Assert.areEqual(`true ${path}`, `${String(isShown)} ${shell.shownFiles.join(",")}`);
      Assert.areEqual(`A web view's download could not be saved in the Downloads folder: Error: ENOSPC|The web view's download is kept at ${path}`, logged.join("|"));
      Assert.areEqual("downloaded", await readFile(path, "utf8"));
      Assert.areEqual(basename(dirname(path)), (await readdir(folder)).join(","));
    });
  }

  @TestMethod
  public async holdsAWaitingDownloadUnderNoNameOfItsOwnUntilItIsAllowed(): Promise<void> {
    await WebViewDownloadRegistryTests.withFilesAsync({}, async (downloads, folder) => {
      const item = new FakeWebViewDownloadItem();
      const act = (action: WebViewDownloadAction): Promise<boolean> => downloads.actAsync("1", action);

      const isStarted = downloads.start(item, WebViewDownloads.ToDownloads, true);
      const isSecondStarted = downloads.start(new FakeWebViewDownloadItem(), WebViewDownloads.ToDownloads, true);
      const isOtherViewStarted = downloads.start(new FakeWebViewDownloadItem(), WebViewDownloads.ToDownloads, true, "2");
      const path = item.getSavePath();
      const held = [basename(path), basename(dirname(path)).startsWith(".download-"), item.isPaused(), downloads.find("1")["state"], downloads.running.length].join(" ");
      const refused = [await act(WebViewDownloadAction.Pause), await act(WebViewDownloadAction.Resume), await act(WebViewDownloadAction.Open),
        await act(WebViewDownloadAction.ShowInFolder), await act(WebViewDownloadAction.Remove)];
      const allowed = [await act(WebViewDownloadAction.Allow), await act(WebViewDownloadAction.Allow), item.isPaused(), downloads.find("1")["state"]].join(" ");
      const listedRunning = JSON.stringify(downloads.registry.listRunning("browser").map(t => [t.view, t.details]));
      await writeFile(path, "saved");
      item.finish("completed");
      const settled = await downloads.settledAsync("1");
      const removed = [await act(WebViewDownloadAction.Remove), downloads.list().length].join(" ");

      Assert.areEqual("true,false,true", [isStarted, isSecondStarted, isOtherViewStarted].join(","));
      Assert.areEqual("waiting true true Waiting 0", held);
      Assert.areEqual("false,false,false,false,false", refused.join(","));
      Assert.areEqual("true false false Progressing", allowed);
      Assert.areEqual(JSON.stringify([["1", { running: 1 }]]), listedRunning);
      Assert.areEqual(`Completed ${join(folder, "report.pdf")}`, `${String(settled["state"])} ${String(settled["path"])}`);
      Assert.areEqual("saved", await readFile(join(folder, "report.pdf"), "utf8"));
      Assert.areEqual("1:Waiting,1:Progressing,1:Completed", downloads.reports.filter(t => t.startsWith("1")).join(","));
      Assert.areEqual("1:1,1:0|0", `${downloads.running.join(",")}|${downloads.registry.listRunning("browser").length}`);
      Assert.areEqual("true 1", removed);
    });
  }

  @TestMethod
  @TestData(WebViewDownloadAction.Allow, "Completed", "report.pdf")
  @TestData(WebViewDownloadAction.Cancel, "Cancelled", "")
  public async keepsADownloadThatEndedWhileItWaitedWaitingUntilThePersonDecides(action: WebViewDownloadAction, state: string, names: string): Promise<void> {
    await WebViewDownloadRegistryTests.withFilesAsync({}, async (downloads, folder) => {
      const item = new FakeWebViewDownloadItem();
      downloads.start(item, WebViewDownloads.ToDownloads, true);
      await writeFile(item.getSavePath(), "saved");
      item.finish("completed");
      await FakeProgramHost.settleAsync();
      const waiting = downloads.find("1")["state"];

      const isTaken = await downloads.actAsync("1", action);
      const settled = await downloads.settledAsync("1");
      await Condition.waitAsync(async () => (await readdir(folder)).join(",") === names);

      Assert.areEqual(`Waiting true ${state}`, [waiting, isTaken, settled["state"]].join(" "));
      Assert.areEqual(state, String(downloads.reports.at(-1)).slice(2));
    });
  }

  @TestMethod
  public async cancelsOnlyTheWaitingDownloadsOfAPageThatIsLeft(): Promise<void> {
    await WebViewDownloadRegistryTests.withFilesAsync({}, async (downloads, folder) => {
      downloads.start(new FakeWebViewDownloadItem());
      downloads.start(new FakeWebViewDownloadItem(), WebViewDownloads.ToDownloads, true);
      downloads.start(new FakeWebViewDownloadItem(), WebViewDownloads.ToDownloads, true, "2");

      const isAsking = [downloads.registry.isWaiting("1"), downloads.registry.isWaiting("3")].join(",");
      downloads.registry.cancelWaiting("1");
      const isAskingLater = downloads.registry.isWaiting("1");
      const states = downloads.list().map(t => t["state"]).join(",");
      downloads.registry.closeWindow(1);
      await Condition.waitAsync(async () => (await readdir(folder)).length === 0);

      Assert.areEqual("true,false,false", [isAsking, isAskingLater].join(","));
      Assert.areEqual("Progressing,Cancelled,Waiting", states);
      Assert.areEqual("1:1,1:0", downloads.running.join(","));
      Assert.areEqual(0, downloads.list().length);
    });
  }

  @TestMethod
  public async saysAPausedDownloadIsCancelledAtOnceAndEndsItOnceNoOtherOneRuns(): Promise<void> {
    await WebViewDownloadRegistryTests.withFilesAsync({}, async (downloads, folder) => {
      const [first, second, other] = [new FakeWebViewDownloadItem(), new FakeWebViewDownloadItem(), new FakeWebViewDownloadItem()];
      for (const item of [first, second, other])
        downloads.start(item);
      for (const id of ["1", "2"])
        await downloads.actAsync(id, WebViewDownloadAction.Pause);

      for (const id of ["1", "2"])
        await downloads.actAsync(id, WebViewDownloadAction.Cancel);
      const states = downloads.list().map(t => t["state"]).join(",");
      const paused = [first, second].map(t => `${t.getState()} ${String(t.isPaused())}`).join(",");
      await writeFile(other.getSavePath(), "other");
      other.finish("completed");
      await downloads.settledAsync("3");
      await Condition.waitAsync(async () => (await readdir(folder)).join(",") === "report.pdf");

      Assert.areEqual("Cancelled,Cancelled,Progressing", states);
      Assert.areEqual("progressing true,progressing true", paused);
      for (const item of [first, second])
        Assert.throws(() => item.getState(), TypeError);
      Assert.areEqual("Cancelled,Cancelled,Completed", downloads.list().map(t => t["state"]).join(","));
      Assert.areEqual("1:1,1:2,1:3,1:2,1:1,1:0", downloads.running.join(","));
    });
  }

  @TestMethod
  public async keepsNothingOfAPausedDownloadThatIsCancelledAndThenReceivesItsLastBytes(): Promise<void> {
    await WebViewDownloadRegistryTests.withFilesAsync({}, async (downloads, folder) => {
      const item = new FakeWebViewDownloadItem();
      downloads.start(item);
      downloads.start(new FakeWebViewDownloadItem());
      await downloads.actAsync("1", WebViewDownloadAction.Pause);
      await downloads.actAsync("1", WebViewDownloadAction.Cancel);

      await writeFile(item.getSavePath(), "whole");
      item.finish("completed");
      await Condition.waitAsync(async () => (await readdir(folder)).length === 1);

      Assert.areEqual("Cancelled,Progressing", downloads.list().map(t => t["state"]).join(","));
      Assert.areEqual("true", (await readdir(folder)).map(t => String(t.startsWith(".download-"))).join(","));
    });
  }

  @TestMethod
  @TestData("listed", "Completed,Progressing", "1:Completed")
  @TestData("removed", "Progressing", "1:Cancelled")
  @TestData("closed", "Progressing", "1:Paused")
  public async saysTheFileIsThereWhenACancelledDownloadHadAlreadyReachedThePlaceThePersonChose(row: string, states: string, reported: string): Promise<void> {
    await WebViewDownloadRegistryTests.withFilesAsync({}, async (downloads, folder) => {
      const chosen = join(folder, "mine.pdf");
      const item = new FakeWebViewDownloadItem();
      downloads.start(item, WebViewDownloads.Ask);
      item.setSavePath(chosen);
      downloads.registry.start(row === "closed" ? 2 : 1, "browser", "2", new FakeWebViewDownloadItem(), WebViewDownloads.ToDownloads);
      await downloads.actAsync("1", WebViewDownloadAction.Pause);
      if (row === "closed")
        downloads.registry.closeWindow(1);
      else
        await downloads.actAsync("1", WebViewDownloadAction.Cancel);
      if (row === "removed")
        await downloads.actAsync("1", WebViewDownloadAction.Remove);
      const early = item.getState();

      await writeFile(chosen, "whole");
      item.finish("completed");
      await FakeProgramHost.settleAsync();
      const listed = [...downloads.list(), ...downloads.registry.list(2, "browser")];

      Assert.areEqual("progressing", early);
      Assert.areEqual(states, listed.map(t => t["state"]).join(","));
      Assert.areEqual(row === "listed" ? chosen : undefined, listed[0]?.["path"]);
      Assert.areEqual(reported, downloads.reports.at(-1));
      Assert.areEqual("whole", await readFile(chosen, "utf8"));
    });
  }

  @TestMethod
  public async keepsACancelledPausedDownloadInTheEngineWhileTheOnlyOtherOneIsPaused(): Promise<void> {
    await WebViewDownloadRegistryTests.withFilesAsync({}, async (downloads, folder) => {
      const [first, second] = [new FakeWebViewDownloadItem(), new FakeWebViewDownloadItem()];
      for (const item of [first, second])
        downloads.start(item);
      for (const id of ["1", "2"])
        await downloads.actAsync(id, WebViewDownloadAction.Pause);

      await downloads.actAsync("1", WebViewDownloadAction.Cancel);
      const states = downloads.list().map(t => t["state"]).join(",");
      const items = [first, second].map(t => `${t.getState()} ${String(t.isPaused())}`).join(",");
      await downloads.actAsync("2", WebViewDownloadAction.Cancel);
      await Condition.waitAsync(async () => (await readdir(folder)).length === 0);

      Assert.areEqual("Cancelled,Paused", states);
      Assert.areEqual("progressing true,progressing true", items);
      for (const item of [first, second])
        Assert.throws(() => item.getState(), TypeError);
      Assert.areEqual("Cancelled,Cancelled", downloads.list().map(t => t["state"]).join(","));
    });
  }

  @TestMethod
  public async endsACancelledPausedDownloadOnceTheOneThatWaitsForThePersonIsInterrupted(): Promise<void> {
    await WebViewDownloadRegistryTests.withFilesAsync({}, async (downloads, folder) => {
      const [paused, waiting] = [new FakeWebViewDownloadItem(), new FakeWebViewDownloadItem()];
      downloads.start(paused);
      downloads.start(waiting, WebViewDownloads.ToDownloads, true);
      await downloads.actAsync("1", WebViewDownloadAction.Pause);
      await downloads.actAsync("1", WebViewDownloadAction.Cancel);
      const early = paused.getState();

      waiting.interrupt();
      await Condition.waitAsync(async () => (await readdir(folder)).length === 1);

      Assert.areEqual("progressing", early);
      Assert.throws(() => paused.getState(), TypeError);
      Assert.areEqual("Cancelled,Waiting", downloads.list().map(t => t["state"]).join(","));
      Assert.areEqual("interrupted", waiting.getState());
    });
  }

  @TestMethod
  public async leavesTheDownloadsOfOtherWindowsAndPagesAloneWhenAWindowOrAPageGoes(): Promise<void> {
    await WebViewDownloadRegistryTests.withFilesAsync({}, async (downloads, folder) => {
      const [waiting, paused, other] = [new FakeWebViewDownloadItem(), new FakeWebViewDownloadItem(), new FakeWebViewDownloadItem()];
      downloads.start(waiting, WebViewDownloads.ToDownloads, true);
      downloads.start(paused, WebViewDownloads.ToDownloads, false, "2");
      downloads.registry.start(2, "browser", "3", other, WebViewDownloads.ToDownloads);
      await downloads.actAsync("2", WebViewDownloadAction.Pause);

      downloads.registry.cancelWaiting("1");
      const reported = downloads.reports.at(-1);
      downloads.registry.closeWindow(1);
      const states = [waiting, paused, other].map(t => t.getState()).join(",");
      other.interrupt();
      await Condition.waitAsync(async () => (await readdir(folder)).length === 1);

      Assert.areEqual("1:Cancelled", reported);
      Assert.areEqual("progressing,progressing,progressing", states);
      for (const item of [waiting, paused])
        Assert.throws(() => item.getState(), TypeError);
      Assert.areEqual("interrupted", other.getState());
    });
  }

  @TestMethod
  public async endsACancelledPausedDownloadWithTheOthersWhenTheAppQuits(): Promise<void> {
    await WebViewDownloadRegistryTests.withFilesAsync({}, async (downloads, folder) => {
      const [paused, other] = [new FakeWebViewDownloadItem(), new FakeWebViewDownloadItem()];
      downloads.start(paused);
      downloads.start(other);
      await downloads.actAsync("1", WebViewDownloadAction.Pause);
      await downloads.actAsync("1", WebViewDownloadAction.Cancel);

      downloads.registry.release();

      Assert.areEqual(0, (await readdir(folder)).length);
      for (const item of [paused, other])
        Assert.throws(() => item.getState(), TypeError);
    });
  }

  @TestMethod
  public async asksWhereToSaveOnlyOnceAWaitingDownloadIsAllowedAndPutsItThere(): Promise<void> {
    await WebViewDownloadRegistryTests.withFilesAsync({}, async (downloads, folder) => {
      const chosen = join(folder, "chosen", "mine.pdf");
      await mkdir(dirname(chosen));
      await writeFile(chosen, "older");
      const item = new FakeWebViewDownloadItem();
      downloads.start(item, WebViewDownloads.Ask, true);
      const early = downloads.asked.length;

      await downloads.actAsync("1", WebViewDownloadAction.Allow);
      const isSecondStarted = downloads.start(new FakeWebViewDownloadItem(), WebViewDownloads.Ask);
      await writeFile(item.getSavePath(), "saved");
      item.finish("completed");
      await FakeProgramHost.settleAsync();
      const asking = downloads.find("1")["state"];
      downloads.choice.resolve(chosen);
      const settled = await downloads.settledAsync("1");
      await Condition.waitAsync(async () => (await readdir(folder)).join(",") === "chosen");

      Assert.areEqual(`0 ${join(folder, "report.pdf")}`, `${early} ${downloads.asked.join(",")}`);
      Assert.areEqual("false Progressing", `${String(isSecondStarted)} ${String(asking)}`);
      Assert.areEqual(`Completed mine.pdf ${chosen}`, ["state", "name", "path"].map(t => settled[t]).join(" "));
      Assert.areEqual("saved", await readFile(chosen, "utf8"));
    });
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async cancelsAnAllowedDownloadWhoseSaveDialogIsDismissedOrCannotShow(isFailing: boolean): Promise<void> {
    await WebViewDownloadRegistryTests.withFilesAsync({}, async (downloads, folder) => {
      downloads.start(new FakeWebViewDownloadItem(), WebViewDownloads.Ask, true);
      await downloads.actAsync("1", WebViewDownloadAction.Allow);

      if (isFailing)
        downloads.choice.reject(new Error("no display"));
      else
        downloads.choice.resolve(null);
      const settled = await downloads.settledAsync("1");
      await Condition.waitAsync(async () => (await readdir(folder)).length === 0);

      Assert.areEqual("Cancelled", settled["state"]);
      Assert.areEqual(isFailing ? "The save dialog of a web view's download could not be shown: Error: no display" : String.empty, downloads.logged.join("|"));
    });
  }

  @TestMethod
  @TestData(1024, "DiskFull", "The disk is full.")
  @TestData(4096, "Stopped", "The download was interrupted.")
  @TestData(null, "Stopped", "The download was interrupted.")
  public async saysTheDiskIsFullOnlyWhereItsFreeSpaceShowsIt(kilobytes: number | null, failure: string, reason: string): Promise<void> {
    const status = await statfs(tmpdir());
    const files = { statfs: () => Object.isNull(kilobytes) ? Promise.reject(new Error("EIO")) : Promise.resolve(Object.assign(status, { bavail: kilobytes - 1, bsize: 1024 })) };
    await WebViewDownloadRegistryTests.withFilesAsync(files, async (downloads, folder) => {
      const [stored, asked, unplaced] = [new FakeWebViewDownloadItem(), new FakeWebViewDownloadItem(), new FakeWebViewDownloadItem()];
      downloads.start(stored);
      downloads.start(asked, WebViewDownloads.Ask);
      asked.setSavePath(join(folder, "asked.pdf"));
      downloads.start(unplaced, WebViewDownloads.Ask, false, "2");
      await writeFile(stored.getSavePath(), "part");

      for (const item of [stored, asked, unplaced])
        item.finish("interrupted");
      const settled = [await downloads.settledAsync("1"), await downloads.settledAsync("2"), await downloads.settledAsync("3")];

      Assert.areEqual([failure, failure, "Stopped"].join(","), settled.map(t => t["failure"]).join(","));
      Assert.areEqual(reason, settled[0]?.["reason"]);
    });
  }

  @TestMethod
  public async tellsAPausedDownloadThatStoppedByItselfFromOneTheModulePaused(): Promise<void> {
    const status = await statfs(tmpdir());
    const room = [4096, 1, 4096];
    await WebViewDownloadRegistryTests.withFilesAsync({ statfs: () => Promise.resolve(Object.assign(status, { bavail: room.shift() ?? 0, bsize: 1024 })) }, async downloads => {
      const item = new FakeWebViewDownloadItem();
      const read = (): string => ["state", "failure", "reason"].map(t => String(downloads.find("1")[t])).join(" ");
      downloads.start(item);

      await downloads.actAsync("1", WebViewDownloadAction.Pause);
      const paused = read();
      await downloads.actAsync("1", WebViewDownloadAction.Resume);
      item.interrupt();
      const stopped = read();
      await downloads.actAsync("1", WebViewDownloadAction.Resume);
      item.receive(10);
      const resumed = read();
      item.interrupt();
      await Condition.waitAsync(() => downloads.find("1")["failure"] === "DiskFull");
      await downloads.actAsync("1", WebViewDownloadAction.Resume);
      item.receive(20);
      item.interrupt();
      const again = read();

      Assert.areEqual("Paused undefined undefined|Paused Stopped undefined|Progressing undefined undefined|Paused Stopped undefined", [paused, stopped, resumed, again].join("|"));
      Assert.areEqual("1:Progressing,1:Paused,1:Progressing,1:Paused,1:Progressing,1:Paused,1:Paused,1:Progressing,1:Paused", downloads.reports.join(","));
    });
  }

  @TestMethod
  public async keepsTheReasonOfTheLatestInterruptionWhenAnEarlierOnesDiskReadingEndsLast(): Promise<void> {
    const roomy = Object.assign(await statfs(tmpdir()), { bavail: 4096, bsize: 1024 });
    const full = Object.assign(await statfs(tmpdir()), { bavail: 0, bsize: 1024 });
    const [first, second] = [Promise.withResolvers<typeof roomy>(), Promise.withResolvers<typeof roomy>()];
    const readings = [first.promise, second.promise];
    await WebViewDownloadRegistryTests.withFilesAsync({ stat: () => Promise.reject(new Error("ENOENT")),
      statfs: () => readings.shift() ?? Promise.reject(new Error("A third reading.")) }, async downloads => {
      const item = new FakeWebViewDownloadItem();
      downloads.start(item);
      item.interrupt();
      await downloads.actAsync("1", WebViewDownloadAction.Resume);
      item.receive(10);
      item.interrupt();

      second.resolve(full);
      await setImmediate();
      const latest = downloads.find("1")["failure"];
      first.resolve(roomy);
      await setImmediate();

      Assert.areEqual("DiskFull,DiskFull", [latest, downloads.find("1")["failure"]].join(","));
      Assert.areEqual(0, readings.length);
    });
  }

  @TestMethod
  public async keepsAnInterruptedDownloadCancelledWhenItIsCancelledBeforeItsDiskIsRead(): Promise<void> {
    const status = await statfs(tmpdir());
    const asked = Promise.withResolvers<typeof status>();
    await WebViewDownloadRegistryTests.withFilesAsync({ stat: () => Promise.reject(new Error("ENOENT")), statfs: () => asked.promise }, async downloads => {
      const item = new FakeWebViewDownloadItem();
      downloads.start(item);

      item.interrupt();
      await downloads.actAsync("1", WebViewDownloadAction.Cancel);
      asked.resolve(Object.assign(status, { bavail: 0, bsize: 1024 }));
      await setImmediate();

      Assert.areEqual("1:Progressing,1:Paused,1:Cancelled", downloads.reports.join(","));
    });
  }

  @TestMethod
  public async saysADownloadFailedOnlyOnceItKnowsWhyAndKeepsItCancelledWhenCancelledMeanwhile(): Promise<void> {
    const status = await statfs(tmpdir());
    const asked = Promise.withResolvers<typeof status>();
    await WebViewDownloadRegistryTests.withFilesAsync({ statfs: () => asked.promise }, async downloads => {
      const [running, waiting] = [new FakeWebViewDownloadItem(), new FakeWebViewDownloadItem("b.pdf")];
      downloads.start(running);
      downloads.start(waiting, WebViewDownloads.ToDownloads, true);

      running.finish("interrupted");
      waiting.finish("interrupted");
      const early = ["1", "2"].map(t => String(downloads.find(t)["state"])).join(",");
      const isCancelled = await downloads.actAsync("2", WebViewDownloadAction.Cancel);
      asked.resolve(Object.assign(status, { bavail: 0, bsize: 1024 }));
      const failed = await downloads.settledAsync("1");
      await Condition.waitAsync(() => downloads.reports.includes("2:Cancelled"));

      Assert.areEqual("Progressing,Waiting true", `${early} ${String(isCancelled)}`);
      Assert.areEqual("DiskFull", failed["failure"]);
      Assert.areEqual("Cancelled", downloads.find("2")["state"]);
    });
  }

  @TestMethod
  public async saysTheDiskIsFullWhereTheFinishedFileFoundNoRoom(): Promise<void> {
    const full = Object.assign(new Error("ENOSPC: no space left"), { code: "ENOSPC" });
    await WebViewDownloadRegistryTests.withFilesAsync(WebViewDownloadRegistryTests.failingMoves(full), async downloads => {
      const [kept, gone] = [new FakeWebViewDownloadItem(), new FakeWebViewDownloadItem("b.pdf")];
      downloads.start(kept);
      const path = kept.getSavePath();
      await writeFile(path, "saved");
      downloads.start(gone, WebViewDownloads.Ask, true);
      await downloads.actAsync("2", WebViewDownloadAction.Allow);
      downloads.choice.resolve("chosen.pdf");

      kept.finish("completed");
      gone.finish("completed");
      const settled = [await downloads.settledAsync("1"), await downloads.settledAsync("2")];

      Assert.areEqual(`Kept The disk is full. It's kept at ${path}|DiskFull The disk is full.`, settled.map(t => `${String(t["failure"])} ${String(t["reason"])}`).join("|"));
    });
  }

  @TestMethod
  public async putsAnAllowedFileOnAnotherDriveAndSaysSoOnlyInTheLogWhenItsCopysFolderStays(): Promise<void> {
    await WebViewDownloadRegistryTests.withDriveAsync(async (downloads, folder) => {
      const item = new FakeWebViewDownloadItem();
      downloads.start(item, WebViewDownloads.Ask, true);
      await writeFile(item.getSavePath(), "saved");
      const chosen = join(folder, "mine.pdf");

      await downloads.actAsync("1", WebViewDownloadAction.Allow);
      downloads.choice.resolve(chosen);
      item.finish("completed");
      const settled = await downloads.settledAsync("1");
      await Condition.waitAsync(() => downloads.logged.length > 0);

      Assert.areEqual(`Completed ${chosen}`, `${String(settled["state"])} ${String(settled["path"])}`);
      Assert.areEqual("saved", await readFile(chosen, "utf8"));
      Assert.isTrue(downloads.logged.join(",").includes("EIO"));
    });
  }

  @TestMethod
  public async asksWithTheNameAloneWithoutADownloadsFolderAndSaysWhenTheFileCannotGoThere(): Promise<void> {
    await WebViewDownloadRegistryTests.withFilesAsync(WebViewDownloadRegistryTests.failingMoves(new Error("EIO")), async downloads => {
      const item = new FakeWebViewDownloadItem();
      downloads.start(item, WebViewDownloads.Ask, true);
      downloads.isFolderUnread = true;

      await downloads.actAsync("1", WebViewDownloadAction.Allow);
      downloads.choice.resolve("chosen.pdf");
      item.finish("completed");
      const settled = await downloads.settledAsync("1");

      Assert.areEqual("report.pdf", downloads.asked.join(","));
      Assert.areEqual(`Failed NotSaved ${Resources.webViewDownloadNotSavedThere}`, ["state", "failure", "reason"].map(t => settled[t]).join(" "));
    });
  }

  @TestMethod
  public async showsTheSaveDialogOfAnAllowedDownloadInItsWindow(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("Ask", async (electron, folder) => {
      const item = new FakeWebViewDownloadItem();
      WebViewDownloadRegistryTests.download(electron, item);
      const early = electron.dialog.saveDialogs.length;

      await WebViewDownloadRegistryTests.actAsync(electron, "1", "Allow");
      const [asked] = electron.dialog.saveDialogs;
      await writeFile(item.getSavePath(), "saved");
      asked?.answer({ canceled: false, filePath: join(folder, "mine.pdf") });
      item.finish("completed");
      await WebViewDownloadRegistryTests.settledAsync(electron, "1");

      Assert.areEqual(`0 ${join(folder, "report.pdf")}`, `${early} ${String(asked?.options.defaultPath)}`);
      Assert.areEqual("saved", await readFile(join(folder, "mine.pdf"), "utf8"));
    }, WebViewDownloadRegistryTests.UNMARKED, true);
  }

  @TestMethod
  public async saysWhetherADownloadOfTheWindowIsStillRunning(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async electron => {
      const askAsync = (): Promise<unknown> => WebViewDownloadRegistryTests.invokeAsync(electron, "desktop:activeDownloads");
      const answers = [await askAsync()];
      const item = new FakeWebViewDownloadItem();
      WebViewDownloadRegistryTests.download(electron, item);
      answers.push(await askAsync(), await electron.ipcMain.invoke("desktop:activeDownloads", { sender: { id: 1 }, senderFrame: null }));
      await WebViewDownloadRegistryTests.completeAsync(electron, item, "1");
      answers.push(await askAsync());

      Assert.areEqual("false,true,false,false", answers.join(","));
    });
  }

  private static withDriveAsync(run: (downloads: WebViewDownloadsFixture, folder: string) => Promise<void>): Promise<void> {
    let own: string | null = null;
    return WebViewDownloadRegistryTests.withFilesAsync({
      renameSync: (from, to) => {
        if (basename(from) !== "waiting" && Object.isNull(own)) {
          own = dirname(from);
          throw Object.assign(new Error("EXDEV"), { code: "EXDEV" });
        }
        renameSync(from, to);
      },
      rmdir: path => path === own ? rmdir(path) : Promise.reject(new Error("EIO"))
    }, run);
  }

  private static failingMoves(error: Error): Partial<IWebViewDownloadFiles> {
    return {
      link: () => Promise.reject(new Error("ENOTSUP")),
      renameSync: () => {
        throw error;
      }
    };
  }

  private static async withFilesAsync(files: Partial<IWebViewDownloadFiles>, run: (downloads: WebViewDownloadsFixture, folder: string) => Promise<void>): Promise<void> {
    const folder = await realpath(await FolderCreation.createTemporaryAsync("desktop-main-process-"));
    const downloads = new WebViewDownloadsFixture(folder, files);
    try {
      await run(downloads, folder);
    }
    finally {
      downloads.registry.release();
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  private static async runAsync(downloads: string | undefined,
    run: (electron: FakeElectron, folder: string, environment: FakeMainProcessEnvironment) => Promise<void>,
    platform: string = WebViewDownloadRegistryTests.UNMARKED, waitsWithoutPress: boolean = false): Promise<void> {
    WebViewDownloadRegistryTests.platform = platform;
    const folder = await realpath(await FolderCreation.createTemporaryAsync("desktop-main-process-"));
    try {
      const environment = new FakeMainProcessEnvironment(WebViewDownloadRegistryTests.platform);
      const electron = await WebViewDownloadRegistryTests.startAsync(environment);
      electron.app.downloads = folder;
      const opened = JsonReader.fromValue(await WebViewDownloadRegistryTests.invokeAsync(electron, "desktop:webViewOpen", "browser", { name: "browser.pane" },
        "workspace-1", null, Object.isUndefined(downloads) ? undefined : { choice: downloads, waitsWithoutPress, needsPermit: false }));
      const guest = electron.webViews.createGuest(MainProcessStartFixture.firstWindow(electron).webContents.id, opened.readString("partition"));
      await WebViewDownloadRegistryTests.invokeAsync(electron, "desktop:webViewAttach", "browser", "1", guest.contents.id);
      guest.contents.url = "https://example.com/page";
      await run(electron, folder, environment);
    }
    finally {
      WebViewDownloadRegistryTests.platform = WebViewDownloadRegistryTests.UNMARKED;
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  private static async completeAsync(electron: FakeElectron, item: FakeWebViewDownloadItem, id: string, text: string = "saved"): Promise<void> {
    await writeFile(item.getSavePath(), text);
    item.finish("completed");
    await WebViewDownloadRegistryTests.settledAsync(electron, id);
  }

  private static async settledAsync(electron: FakeElectron, id: string): Promise<void> {
    await Condition.waitAsync(async () => (await WebViewDownloadRegistryTests.listAsync(electron)).some(t => t["id"] === id && t["state"] !== "Progressing"));
  }

  private static startAsync(environment: FakeMainProcessEnvironment): Promise<FakeElectron> {
    environment.webViews = new Map([["browser", WebViewDeclaration.fromJson({ methods: [], events: [] })]]);
    return MainProcessStartFixture.startReadyAsync(environment.platform, new FakeRuntimeLauncher(), new FakeElectron(), new FakeDeviceIdentity(), environment);
  }

  private static async invokeAsync(electron: FakeElectron, channel: string, ...values: unknown[]): Promise<unknown> {
    return await electron.ipcMain.invoke(channel, MainProcessStartFixture.trustedEvent(WebViewDownloadRegistryTests.platform), ...values);
  }

  private static actAsync(electron: FakeElectron, id: string, action: string): Promise<unknown> {
    return WebViewDownloadRegistryTests.invokeAsync(electron, "desktop:webViewDownloadAct", "browser", id, action);
  }

  private static async savePictureAsync(electron: FakeElectron, address: string, name: string, type: string): Promise<readonly [boolean, FakeWebViewDownloadItem]> {
    const contents = electron.webViews.views[0]?.contents;
    contents?.emit("context-menu", {}, WebViewMenuParamsFixture.create({ mediaType: "image", hasImageContents: true, srcURL: address }));
    const menus = WebViewDownloadRegistryTests.events(electron).filter(t => t["kind"] === "ContextMenu").length;
    await WebViewDownloadRegistryTests.invokeAsync(electron, "desktop:webViewMenuAct", "browser", "1", menus, "SaveImage");
    const asked = /downloadURL (\S+)/u.exec(contents?.calls.at(-1) ?? String.empty)?.[1] ?? String.empty;
    const item = new FakeWebViewDownloadItem(name, type, [asked, asked.replace(address, "https://cdn.example/photo.php")]);
    return [WebViewDownloadRegistryTests.download(electron, item), item];
  }

  private static download(electron: FakeElectron, item: FakeWebViewDownloadItem): boolean {
    return electron.webViews.session(WebViewDownloadRegistryTests.PARTITION).download(item, electron.webViews.views[0]?.contents.id ?? null);
  }

  private static async listAsync(electron: FakeElectron, module: string = "browser"): Promise<JsonObject[]> {
    const list = await WebViewDownloadRegistryTests.invokeAsync(electron, "desktop:webViewDownloads", module);
    return JsonReader.fromValue({ list }).readObjectArray("list").map(t => t.toJson());
  }

  private static events(electron: FakeElectron): JsonObject[] {
    return MainProcessStartFixture.firstWindow(electron).webContents.sent.filter(t => t[0] === "desktop:webViewEvent")
      .map(t => JsonReader.fromValue(t[1]).toJson());
  }

  private static reports(electron: FakeElectron, id: string): string[] {
    return WebViewDownloadRegistryTests.events(electron).filter(t => t["kind"] === "Download")
      .map(t => JsonReader.fromValue(t).readObject("details").readObject("download"))
      .filter(t => t.readString("id") === id).map(t => `${t.readString("state")} ${t.readInteger("received")}`);
  }
}
