/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, readdir, rename, rm, stat, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { FolderCreation } from "@noldova/desktop.runtime";

import { WebViewEngineFolder } from "../../src/services/web-view-engine-folder.js";
import { FakeApplicationHost } from "../fixtures/fake-application-host.fixture.js";
import { FakeFolderProtector } from "../fixtures/fake-folder-protector.fixture.js";
import { FileNumbersFixture } from "../fixtures/file-numbers.fixture.js";

@TestClass
export class WebViewEngineFolderTests {
  private static readonly WINDOWS_FILE: string = "0a1b2c3d-0a1b-0a1b-0a1b-0a1b2c3d4e5f.tmp";
  private static readonly MAC_FILE: string = ".com.noldova.sample.Ab12Cd";
  private static readonly LINUX_FILE: string = ".org.chromium.Chromium.Ab12Cd";

  @TestMethod
  public async givesTheEngineAFolderOnlyThePersonCanReadAndStillKnowsThePersonsOwn(): Promise<void> {
    await WebViewEngineFolderTests.runAsync(async (app, folder, logged, profile) => {
      const own = join(profile, "downloads");
      const before = [folder.path, folder.isOnOtherDrive, folder.readPersonFolder()].join();

      await folder.keepApartAsync();
      const mode = (await stat(own)).mode & 0o777;
      const person = folder.readPersonFolder();
      const isApart = folder.isOnOtherDrive;
      await rm(own, { recursive: true });
      await folder.keepApartAsync();
      const isBack = existsSync(own);
      const engine = app.downloads;
      app.downloads = "Elsewhere";
      const moved = folder.readPersonFolder();
      await folder.keepApartAsync();

      Assert.areEqual(",false,Downloads", before);
      Assert.areEqual(`${own}|Downloads|false|true|Elsewhere`, [engine, person, isApart, isBack, moved].join("|"));
      Assert.areEqual(`${own}|${own}|Elsewhere`, [app.downloads, folder.path, folder.readPersonFolder()].join("|"));
      if (process.platform !== "win32")
        Assert.areEqual(0o700, mode);
      Assert.areEqual(String.empty, logged.join());
    });
  }

  @TestMethod
  public async tellsNoOtherDriveWhenBothFoldersAreOnOne(): Promise<void> {
    await WebViewEngineFolderTests.runAsync(async (app, folder, _logged, profile) => {
      app.downloads = profile;

      await folder.keepApartAsync();

      Assert.isFalse(folder.isOnOtherDrive);
    });
  }

  @TestMethod
  public async leavesTheEnginesFolderAsItIsWhenItsOwnCannotBeUsedAndLogsThatOnce(): Promise<void> {
    await WebViewEngineFolderTests.runAsync(async (app, folder, logged, profile) => {
      await writeFile(join(profile, "downloads"), "a file");

      await folder.keepApartAsync();
      await folder.keepApartAsync();

      Assert.areEqual("Downloads||Downloads", [app.downloads, folder.path, folder.readPersonFolder()].join("|"));
      Assert.areEqual(1, logged.length);
      Assert.isTrue(logged[0]?.startsWith("The engine keeps the first moments of web views' downloads in the Downloads folder, since the app's own folder can't be used: ") === true);
    });
  }

  @TestMethod
  @TestData(false)
  @TestData(true)
  public async givesTheEngineItsFolderOnlyOnceItIsProtectedAndProtectsItAgainOnlyWhenItIsMadeAnew(isMadeByAnother: boolean): Promise<void> {
    await WebViewEngineFolderTests.runAsync(async (app, _folder, logged, profile) => {
      const own = join(profile, "downloads");
      const protector = new FakeFolderProtector();
      const protection = Promise.withResolvers<void>();
      protector.answer = protection.promise;
      const folder = new WebViewEngineFolder(app, protector, t => logged.push(t));

      const both = [folder.keepApartAsync(), folder.keepApartAsync()];
      const during = [app.downloads, folder.path].join("|");
      protection.resolve();
      await Promise.all(both);
      await folder.keepApartAsync();
      const once = protector.folders.join();
      const other = join(profile, "other");
      await mkdir(other);
      await rm(own, { recursive: true });
      if (isMadeByAnother)
        await rename(other, own);
      await folder.keepApartAsync();

      Assert.areEqual("Downloads|", during);
      Assert.areEqual(own, once);
      Assert.areEqual(`${own},${own}`, protector.folders.join());
      Assert.areEqual(`${own}|${own}|Downloads|`, [app.downloads, folder.path, folder.readPersonFolder(), logged.join()].join("|"));
    });
  }

  @TestMethod
  public async protectsAFolderAgainWhoseNumberDiffersFromTheOneBeforeOnlyInItsLowestBits(): Promise<void> {
    await WebViewEngineFolderTests.runAsync(async (app, _folder, logged, profile) => {
      const own = join(profile, "downloads");
      const protector = new FakeFolderProtector();
      const folder = new WebViewEngineFolder(app, protector, t => logged.push(t));
      using numbers = new FileNumbersFixture(own);

      await folder.keepApartAsync();
      await folder.keepApartAsync();
      const once = protector.folders.join();
      numbers.named = FileNumbersFixture.NEIGHBOR;
      await folder.keepApartAsync();

      Assert.areEqual(own, once);
      Assert.areEqual(`${own},${own}`, protector.folders.join());
      Assert.areEqual(String.empty, logged.join());
    });
  }

  @TestMethod
  @TestData(false, "Downloads")
  @TestData(true, "Elsewhere")
  public async givesTheEngineThePersonsFolderBackWhenItsOwnCannotBeProtectedAndTriesThatOnce(isMoved: boolean, expected: string): Promise<void> {
    await WebViewEngineFolderTests.runAsync(async (app, _folder, logged, profile) => {
      const protector = new FakeFolderProtector();
      const folder = new WebViewEngineFolder(app, protector, t => logged.push(t));
      await folder.keepApartAsync();
      await rm(join(profile, "downloads"), { recursive: true });
      if (isMoved)
        app.downloads = "Elsewhere";
      protector.answer = Promise.reject(new Error("Access is denied."));

      await folder.keepApartAsync();
      await folder.keepApartAsync();

      Assert.areEqual(2, protector.folders.length);
      Assert.areEqual(`${expected}||${expected}`, [app.downloads, folder.path, folder.readPersonFolder()].join("|"));
      Assert.areEqual("The engine keeps the first moments of web views' downloads in the Downloads folder, since the app's own folder can't be used: Error: Access is denied.",
        logged.join());
    });
  }

  @TestMethod
  public async removesOnlyTheEnginesOwnFilesAndFollowsNoLink(): Promise<void> {
    await WebViewEngineFolderTests.runAsync(async (_app, folder, logged, profile) => {
      const own = join(profile, "downloads");
      const none = folder.list().length;
      await mkdir(join(own, ".folder.Ab12Cd"), { recursive: true });
      const files = [WebViewEngineFolderTests.WINDOWS_FILE, WebViewEngineFolderTests.MAC_FILE, WebViewEngineFolderTests.LINUX_FILE];
      for (const name of [...files, "report.pdf", ".hidden"])
        await writeFile(join(own, name), "bytes");

      const listed = [...folder.list()].sort().join();
      folder.remove(folder.list());
      folder.remove(["gone.tmp", ".folder.Ab12Cd"]);
      const left = (await readdir(own)).sort().join();

      Assert.areEqual(0, none);
      Assert.areEqual([...files].sort().join(), listed);
      Assert.areEqual(".folder.Ab12Cd,.hidden,report.pdf", left);
      Assert.areEqual(1, logged.length);
      Assert.isTrue(logged[0]?.startsWith("A file the engine left of a web view's download could not be removed: ") === true);
    });
    await WebViewEngineFolderTests.runAsync(async (_app, folder, _logged, profile) => {
      const other = join(profile, "other");
      await mkdir(other);
      await writeFile(join(other, WebViewEngineFolderTests.LINUX_FILE), "bytes");
      await symlink(other, join(profile, "downloads"), "junction");

      Assert.areEqual(0, folder.list().length);
    });
  }

  @TestMethod
  public listsNothingAndLogsWhyWhenTheProfileIsUnknown(): void {
    const logged: string[] = [];
    const app = new FakeApplicationHost(true, false);
    app.sessionData = null;
    const folder = new WebViewEngineFolder(app, new FakeFolderProtector(), t => logged.push(t));

    Assert.areEqual(0, folder.list().length);
    Assert.areEqual("A file the engine left of a web view's download could not be removed: Error: Failed to get 'sessionData' path", logged.join());
  }

  private static async runAsync(run: (app: FakeApplicationHost, folder: WebViewEngineFolder, logged: string[], profile: string) => Promise<void>): Promise<void> {
    const profile = await FolderCreation.createTemporaryAsync("desktop-engine-folder-");
    try {
      const app = new FakeApplicationHost(true, false);
      app.sessionData = profile;
      const logged: string[] = [];
      await run(app, new WebViewEngineFolder(app, new FakeFolderProtector(), t => logged.push(t)), logged, profile);
    }
    finally {
      await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }
}
