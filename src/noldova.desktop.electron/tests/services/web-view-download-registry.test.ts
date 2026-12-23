/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { renameSync, rmSync, rmdirSync } from "node:fs";
import { link, open, readdir, readFile, realpath, rm, rmdir, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewDeclaration, WebViewDownloads } from "@noldova/desktop.protocol";
import { FolderCreation } from "@noldova/desktop.runtime";

import type { IWebViewDownloadFiles } from "../../src/interfaces/i-web-view-download-files.js";
import { ShellOpener } from "../../src/services/shell-opener.js";
import { WebViewDownloadMark } from "../../src/services/web-view-download-mark.js";
import { WebViewDownloadRegistry } from "../../src/services/web-view-download-registry.js";
import { Condition } from "../fixtures/condition.fixture.js";
import { FakeDeviceIdentity } from "../fixtures/fake-device-identity.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import { FakeProgramHost } from "../fixtures/fake-program-host.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";
import { FakeShellHost } from "../fixtures/fake-shell-host.fixture.js";
import { FakeWebViewDownloadItem } from "../fixtures/fake-web-view-download-item.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";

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
      "workspace-1", null, "Anywhere");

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
      const [listed] = await WebViewDownloadRegistryTests.listAsync(electron);

      Assert.areEqual("Failed The download was interrupted.", `${String(listed?.["state"])} ${String(listed?.["reason"])}`);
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
      const window = MainProcessStartFixture.firstWindow(electron);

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
      Assert.isTrue(environment.errors.includes("A web view's download was saved without macOS's quarantine mark: Error: "));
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
        const logged: string[] = [];
        const registry = WebViewDownloadRegistryTests.createRegistry(folder, {
          link,
          open,
          renameSync,
          rm,
          rmSync,
          rmdir: () => Promise.reject(new Error("EBUSY")),
          rmdirSync: rmdirSyncNow,
          waitSync: () => undefined
        }, logged);
        const item = new FakeWebViewDownloadItem();
        registry.start(1, "browser", "1", item, WebViewDownloads.ToDownloads);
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
    const folder = await realpath(await FolderCreation.createTemporaryAsync("desktop-main-process-"));
    try {
      const logged: string[] = [];
      const registry = WebViewDownloadRegistryTests.createRegistry(folder, {
        link: () => Promise.reject(new Error("ENOTSUP")),
        open,
        renameSync: () => {
          throw new Error("ENOSPC");
        },
        rm,
        rmSync,
        rmdir,
        rmdirSync,
        waitSync: () => undefined
      }, logged);
      const item = new FakeWebViewDownloadItem();
      registry.start(1, "browser", "1", item, WebViewDownloads.ToDownloads);
      const path = item.getSavePath();
      await writeFile(path, "downloaded");

      item.finish("completed");
      await Condition.waitAsync(async () => logged.length === 2 && (await readdir(folder)).length === 1);
      const [listed] = registry.list(1, "browser");
      registry.release();

      Assert.areEqual(`Failed The download couldn't be saved in the downloads folder. It's kept at ${path}`, `${String(listed?.["state"])} ${String(listed?.["reason"])}`);
      Assert.areEqual(`A web view's download could not be saved in the Downloads folder: Error: ENOSPC|The web view's download is kept at ${path}`, logged.join("|"));
      Assert.areEqual("downloaded", await readFile(path, "utf8"));
      Assert.areEqual(basename(dirname(path)), (await readdir(folder)).join(","));
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  private static createRegistry(folder: string, files: IWebViewDownloadFiles, logged: string[]): WebViewDownloadRegistry {
    const environment = new FakeMainProcessEnvironment("linux");
    const opener = new ShellOpener(new FakeShellHost(), "linux", environment.files, "logs", "backups", "licenses", () => undefined);
    const mark = new WebViewDownloadMark(environment, environment.programs, () => undefined);
    return new WebViewDownloadRegistry(opener, mark, files, () => null, () => folder, () => 0, () => Promise.resolve(), () => undefined, t => logged.push(t));
  }

  private static async runAsync(downloads: string | undefined,
    run: (electron: FakeElectron, folder: string, environment: FakeMainProcessEnvironment) => Promise<void>,
    platform: string = WebViewDownloadRegistryTests.UNMARKED): Promise<void> {
    WebViewDownloadRegistryTests.platform = platform;
    const folder = await realpath(await FolderCreation.createTemporaryAsync("desktop-main-process-"));
    try {
      const environment = new FakeMainProcessEnvironment(WebViewDownloadRegistryTests.platform);
      const electron = await WebViewDownloadRegistryTests.startAsync(environment);
      electron.app.downloads = folder;
      const opened = JsonReader.fromValue(await WebViewDownloadRegistryTests.invokeAsync(electron, "desktop:webViewOpen", "browser", { name: "browser.pane" },
        "workspace-1", null, downloads));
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
