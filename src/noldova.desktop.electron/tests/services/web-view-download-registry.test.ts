/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { realpath, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import "@noldova/context.core";
import { type JsonObject, JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewDeclaration } from "@noldova/desktop.protocol";
import { FolderCreation } from "@noldova/desktop.runtime";

import { Condition } from "../fixtures/condition.fixture.js";
import { FakeDeviceIdentity } from "../fixtures/fake-device-identity.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import { FakeProgramHost } from "../fixtures/fake-program-host.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";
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
      const second = new FakeWebViewDownloadItem("REPORT.pdf");

      const prevented = [WebViewDownloadRegistryTests.download(electron, item), WebViewDownloadRegistryTests.download(electron, second)];
      const paths = [item.getSavePath(), second.getSavePath()];
      item.receive(10);
      electron.webViews.time += 249;
      item.receive(20);
      electron.webViews.time += 1;
      item.receive(30);
      item.receive(100);
      item.finish("completed");
      const [listed] = await WebViewDownloadRegistryTests.listAsync(electron);
      const path = join(folder, "report (1).pdf");

      Assert.areEqual("false,false", prevented.join(","));
      Assert.areEqual(path, paths[0]);
      Assert.isTrue(paths[1] !== paths[0] && paths[1]?.toLowerCase() !== paths[0]?.toLowerCase() && paths[1] !== join(folder, "report.pdf"));
      Assert.areEqual("Progressing 0,Progressing 30,Completed 100", WebViewDownloadRegistryTests.reports(electron, "1").join(","));
      Assert.areEqual(JSON.stringify({ id: "1", view: "1", address: "https://example.com/report.pdf", name: "report (1).pdf", path,
        type: "application/pdf", received: 100, total: 100, canResume: true, state: "Completed" }), JSON.stringify(listed));
    });
  }

  @TestMethod
  public async reportsTheLastProgressOfADownloadThatStallsButNoneOnceItEndedOrItsWindowClosed(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async (electron, _folder, environment) => {
      const [stalled, ended, left] = [new FakeWebViewDownloadItem(), new FakeWebViewDownloadItem("b.pdf"), new FakeWebViewDownloadItem("c.pdf")];
      for (const started of [stalled, ended, left])
        WebViewDownloadRegistryTests.download(electron, started);
      electron.webViews.time += 50;
      for (const item of [stalled, ended]) {
        item.receive(10);
        item.receive(40);
      }
      ended.finish("completed");
      const waits = electron.webViews.clock.waits.slice(-2);
      electron.webViews.time += 200;
      electron.webViews.clock.advance(200);
      await FakeProgramHost.settleAsync();
      const reports = [WebViewDownloadRegistryTests.reports(electron, "1"), WebViewDownloadRegistryTests.reports(electron, "2")];
      await environment.programs.answerAsync(String.empty);
      left.receive(10);
      left.receive(20);
      const window = MainProcessStartFixture.firstWindow(electron);
      const sent = window.webContents.sent.length;
      window.destroy();
      electron.webViews.clock.advance(250);
      await FakeProgramHost.settleAsync();

      Assert.areEqual("200,200", waits.join(","));
      Assert.areEqual("Progressing 0,Progressing 40|Progressing 0", reports.map(t => t.join(",")).join("|"));
      Assert.isFalse(window.webContents.sent.slice(sent).some(t => t[0] === "desktop:webViewEvent" && JSON.stringify(t[1]).includes("\"received\":20")));
    }, "darwin");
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
      for (const saved of [item, program]) {
        await writeFile(saved.getSavePath(), "saved");
        saved.finish("completed");
      }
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
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async electron => {
      const [item, done] = [new FakeWebViewDownloadItem(), new FakeWebViewDownloadItem()];
      WebViewDownloadRegistryTests.download(electron, item);
      WebViewDownloadRegistryTests.download(electron, done);
      done.finish("completed");

      electron.ipcMain.send("desktop:webViewClose", MainProcessStartFixture.trustedEvent(WebViewDownloadRegistryTests.platform), "browser", "1");
      electron.webViews.time += 250;
      item.receive(50);
      const reports = WebViewDownloadRegistryTests.reports(electron, "1");
      const listed = (await WebViewDownloadRegistryTests.listAsync(electron)).map(t => t["state"]);
      MainProcessStartFixture.firstWindow(electron).destroy();

      Assert.areEqual("Progressing 0,Progressing 50", reports.join(","));
      Assert.areEqual("Progressing,Completed", listed.join(","));
      Assert.throws(() => item.getState(), TypeError);
    });
  }

  @TestMethod
  public async cancelsWhatStillRunsWhenTheAppQuits(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async electron => {
      const item = new FakeWebViewDownloadItem();
      WebViewDownloadRegistryTests.download(electron, item);
      const window = MainProcessStartFixture.firstWindow(electron);

      electron.app.quit();
      await MainProcessStartFixture.answerSaveAsync(electron, WebViewDownloadRegistryTests.platform, window, 1);
      await Condition.waitAsync(() => window.isGone);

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
      Assert.areEqual("taken,taken,refused,refused", afterInput);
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

      Assert.areEqual([`${"語".repeat(83)}.pdf`, `${"語".repeat(82)} (1).pdf`, `${"a".repeat(250)}.bbbb`].map(t => join(folder, t)).join("|"),
        items.map(t => t.getSavePath()).join("|"));
    });
  }

  @TestMethod
  public async marksASavedFileOnMacBeforeItSaysItIsCompletedAndOpensOrShowsItOnlyThen(): Promise<void> {
    await WebViewDownloadRegistryTests.runAsync("ToDownloads", async (electron, _folder, environment) => {
      const [item, unmarked, cancelled] = [new FakeWebViewDownloadItem(), new FakeWebViewDownloadItem("b.pdf"), new FakeWebViewDownloadItem("c.pdf")];
      for (const started of [item, unmarked, cancelled])
        WebViewDownloadRegistryTests.download(electron, started);
      cancelled.finish("cancelled");
      const path = item.getSavePath();
      await writeFile(path, "saved");
      const runs = environment.programs.runs.length;

      item.finish("completed");
      const isShown = WebViewDownloadRegistryTests.actAsync(electron, "1", "ShowInFolder");
      const isOpened = WebViewDownloadRegistryTests.actAsync(electron, "1", "Open");
      const settled: string[] = [];
      void isShown.then(() => settled.push("ShowInFolder"));
      void isOpened.then(() => settled.push("Open"));
      await FakeProgramHost.settleAsync();
      const early = `${WebViewDownloadRegistryTests.reports(electron, "1").join(",")} ${settled.length}`;
      const run = environment.programs.runs[runs];
      await environment.programs.answerAsync(String.empty);
      await isShown;
      await isOpened;
      unmarked.finish("completed");
      await environment.programs.failAsync();

      Assert.areEqual("Progressing 0 0", early);
      Assert.areEqual(runs + 2, environment.programs.runs.length);
      Assert.areEqual(`/usr/bin/xattr -w com.apple.quarantine|${path}`, `${run?.file} ${run?.programArguments.slice(0, 2).join(" ")}|${run?.programArguments[3]}`);
      Assert.isTrue(/^0081;[0-9a-f]{8};[^;]+;$/.test(run?.programArguments[2] ?? String.empty), run?.programArguments[2]);
      Assert.areEqual("Progressing 0,Completed 0", WebViewDownloadRegistryTests.reports(electron, "1").join(","));
      Assert.areEqual("Open,ShowInFolder", settled.sort().join(","));
      Assert.areEqual("Progressing 0,Completed 0", WebViewDownloadRegistryTests.reports(electron, "2").join(","));
      Assert.areEqual("Progressing 0,Cancelled 0", WebViewDownloadRegistryTests.reports(electron, "3").join(","));
      Assert.isTrue(environment.errors.includes("A web view's download was saved without macOS's quarantine mark: Error: "));
    }, "darwin");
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
      await rm(folder, { recursive: true, force: true });
    }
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
