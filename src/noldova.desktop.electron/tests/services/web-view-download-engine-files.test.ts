/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, rm, statfs, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setImmediate } from "node:timers/promises";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { WebViewDeclaration, WebViewDownloadAction, WebViewDownloads } from "@noldova/desktop.protocol";
import { FolderCreation } from "@noldova/desktop.runtime";

import { Condition } from "../fixtures/condition.fixture.js";
import { FakeDeviceIdentity } from "../fixtures/fake-device-identity.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import { FakeRuntimeLauncher } from "../fixtures/fake-runtime-launcher.fixture.js";
import { FakeWebViewDownloadItem } from "../fixtures/fake-web-view-download-item.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { WebViewDownloadsFixture } from "../fixtures/web-view-downloads.fixture.js";

@TestClass
export class WebViewDownloadEngineFilesTests {
  private static readonly LARGE: number = 65 * 1024 * 1024;

  @TestMethod
  public async removesTheEnginesFilesAtTheStartAndAfterARefusalAndLeavesThePersonsFolderAlone(): Promise<void> {
    const profile = await FolderCreation.createTemporaryAsync("desktop-engine-files-");
    try {
      const own = join(profile, "downloads");
      const [old, refused] = [join(own, ".org.chromium.Chromium.Ab12Cd"), join(own, ".org.chromium.Chromium.Ef34Gh")];
      await mkdir(own);
      await writeFile(old, "bytes");
      const fake = new FakeElectron();
      fake.app.sessionData = profile;
      const environment = new FakeMainProcessEnvironment("linux");
      environment.webViews = new Map([["browser", WebViewDeclaration.fromJson({ methods: [], events: [] })]]);
      const electron = await MainProcessStartFixture.startReadyAsync("linux", new FakeRuntimeLauncher(), fake, new FakeDeviceIdentity(), environment);
      const isCleared = !existsSync(old);
      const before = electron.app.downloads;
      const opened = JsonReader.fromValue(await electron.ipcMain.invoke("desktop:webViewOpen", MainProcessStartFixture.trustedEvent("linux"), "browser", { name: "browser.pane" },
        "workspace-1", null, undefined));
      const engine = electron.app.downloads;
      const window = new FakeWebViewDownloadItem();
      electron.defaultSession.download(window);
      await writeFile(refused, "bytes");

      const isRefused = electron.webViews.session(opened.readString("partition")).download(new FakeWebViewDownloadItem(), null);
      electron.webViews.clock.advance(5000);
      await setImmediate();
      const isKept = existsSync(refused);
      window.finish("cancelled");
      electron.webViews.clock.advance(5000);
      await setImmediate();

      Assert.areEqual(`true|Downloads|${own}`, [isCleared, before, engine].join("|"));
      Assert.areEqual("true,true,false", [isRefused, isKept, existsSync(refused)].join());
    }
    finally {
      await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  public async leavesTheEnginesFolderAsItIsOnWindowsWhenItsOwnCannotBeProtected(): Promise<void> {
    const profile = await FolderCreation.createTemporaryAsync("desktop-engine-files-");
    try {
      const fake = new FakeElectron();
      fake.app.sessionData = profile;
      const environment = new FakeMainProcessEnvironment("win32");
      environment.webViews = new Map([["browser", WebViewDeclaration.fromJson({ methods: [], events: [] })]]);
      const electron = await MainProcessStartFixture.startReadyAsync("win32", new FakeRuntimeLauncher(), fake, new FakeDeviceIdentity(), environment);

      const opened = await electron.ipcMain.invoke("desktop:webViewOpen", MainProcessStartFixture.trustedEvent("win32"), "browser", { name: "browser.pane" },
        "workspace-1", null, undefined);

      Assert.isFalse(Object.isNull(opened));
      Assert.areEqual("Downloads", electron.app.downloads);
      Assert.isTrue(environment.errors.includes("since the app's own folder can't be used: ") && environment.errors.includes("SystemRoot is not set"), environment.errors);
    }
    finally {
      await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  @TestMethod
  public async removesWhatIsStillThereAWhileAfterEachRefusal(): Promise<void> {
    await WebViewDownloadEngineFilesTests.runAsync(async downloads => {
      const { engineFolder, registry } = downloads;
      const waits: number[] = [];
      const answers: PromiseWithResolvers<void>[] = [];
      downloads.waitAsync = milliseconds => {
        waits.push(milliseconds);
        const answer = Promise.withResolvers<void>();
        answers.push(answer);
        return answer.promise;
      };

      await registry.clearRefusedAsync();
      engineFolder.names = ["first"];
      const clearing = registry.clearRefusedAsync();
      engineFolder.names.push("second");
      await registry.clearRefusedAsync();
      answers[0]?.resolve();
      await Condition.waitAsync(() => answers.length === 2);
      const removed = engineFolder.removals.join("|");
      answers[1]?.resolve();
      await clearing;

      Assert.areEqual("first", removed);
      Assert.areEqual("first|second", engineFolder.removals.join("|"));
      Assert.areEqual("5000,5000", waits.join());
    });
  }

  @TestMethod
  public async removesNothingWhileThePersonChoosesWhereToSaveAFile(): Promise<void> {
    await WebViewDownloadEngineFilesTests.runAsync(async (downloads, folder) => {
      const { engineFolder, registry } = downloads;
      const item = new FakeWebViewDownloadItem();
      downloads.start(item, WebViewDownloads.Ask);
      engineFolder.names = ["chosen"];

      await registry.clearRefusedAsync();
      const during = engineFolder.removals.length;
      item.setSavePath(join(folder, "report.pdf"));
      item.finish("completed");
      await Condition.waitAsync(() => engineFolder.removals.length > 0);

      Assert.areEqual(0, during);
      Assert.areEqual("chosen", engineFolder.removals.join("|"));
    });
  }

  @TestMethod
  @TestData("saved")
  @TestData("dismissed")
  @TestData("paused")
  public async holdsALargeFileForAnotherDriveWhileThePersonChoosesAndGoesOnAfter(end: string): Promise<void> {
    await WebViewDownloadEngineFilesTests.runAsync(async (downloads, folder) => {
      downloads.engineFolder.isOnOtherDrive = true;
      const checks: PromiseWithResolvers<void>[] = [];
      downloads.waitAsync = () => {
        const check = Promise.withResolvers<void>();
        checks.push(check);
        return check.promise;
      };
      const passAsync = async (): Promise<void> => {
        for (const check of checks.splice(0))
          check.resolve();
        await setImmediate();
      };
      const item = new FakeWebViewDownloadItem();
      downloads.start(item, WebViewDownloads.Ask);
      item.receive(1024);
      const isSmallHeld = item.isPaused();

      item.receive(WebViewDownloadEngineFilesTests.LARGE);
      item.receive(WebViewDownloadEngineFilesTests.LARGE);
      const isHeld = item.isPaused();
      const state = downloads.find("1")["state"];
      await passAsync();
      const isStillHeld = item.isPaused();
      if (end === "saved")
        item.setSavePath(join(folder, "report.pdf"));
      else if (end === "dismissed")
        item.finish("cancelled");
      else
        await downloads.actAsync("1", WebViewDownloadAction.Pause);
      await passAsync();

      Assert.areEqual("false,true,Progressing,true", [isSmallHeld, isHeld, state, isStillHeld].join());
      Assert.areEqual(end === "saved" ? "Progressing" : end === "dismissed" ? "Cancelled" : "Paused", String(downloads.find("1")["state"]));
      if (end === "saved")
        Assert.isFalse(item.isPaused());
    });
  }

  @TestMethod
  public async letsALargeFileGoOnWhileThePersonChoosesOnTheSameDrive(): Promise<void> {
    await WebViewDownloadEngineFilesTests.runAsync(downloads => {
      const item = new FakeWebViewDownloadItem();
      downloads.start(item, WebViewDownloads.Ask);

      item.receive(WebViewDownloadEngineFilesTests.LARGE);

      Assert.isFalse(item.isPaused());
      return Promise.resolve();
    });
  }

  @TestMethod
  @TestData("Ask", 0, false, "DiskFull")
  @TestData("ToDownloads", 0, false, "DiskFull")
  @TestData("ToDownloads", 0, true, "Stopped")
  @TestData("Ask", 4096, false, "Stopped")
  @TestData("ToDownloads", 4096, false, "Stopped")
  @TestData("Ask", -1, false, "Stopped")
  public async saysTheDiskIsFullWhenTheOneWithTheEnginesFolderIsUntilTheFileIsInItsPlace(choice: string, kilobytes: number, isInPlace: boolean, failure: string): Promise<void> {
    const status = await statfs(tmpdir());
    const read = (path: string): Promise<typeof status> => path === "engine" && kilobytes < 0 ? Promise.reject(new Error("EIO"))
      : Promise.resolve(Object.assign(status, { bavail: path === "engine" ? kilobytes : 1024 * 1024, bsize: 1024 }));
    const folder = await FolderCreation.createTemporaryAsync("desktop-engine-files-");
    const downloads = new WebViewDownloadsFixture(folder, { statfs: t => read(String(t)) });
    try {
      await downloads.registry.keepApartAsync();
      const item = new FakeWebViewDownloadItem();
      downloads.start(item, choice === "Ask" ? WebViewDownloads.Ask : WebViewDownloads.ToDownloads);
      if (isInPlace)
        await writeFile(item.getSavePath(), "part");

      item.finish("interrupted");
      const listed = await downloads.settledAsync("1");

      Assert.areEqual(`Failed ${failure}`, `${String(listed["state"])} ${String(listed["failure"])}`);
    }
    finally {
      downloads.registry.release();
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }

  private static async runAsync(run: (downloads: WebViewDownloadsFixture, folder: string) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-engine-files-");
    const downloads = new WebViewDownloadsFixture(folder);
    try {
      await run(downloads, folder);
    }
    finally {
      downloads.registry.release();
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }
}
