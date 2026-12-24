/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { mkdir, readdir, rm, stat, symlink, writeFile } from "node:fs/promises";
import { join } from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { FolderCreation } from "@noldova/desktop.runtime";

import { WebViewEngineFolder } from "../../src/services/web-view-engine-folder.js";
import { FakeApplicationHost } from "../fixtures/fake-application-host.fixture.js";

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

      folder.keepApart();
      const mode = (await stat(own)).mode & 0o777;
      const person = folder.readPersonFolder();
      const isApart = folder.isOnOtherDrive;
      await rm(own, { recursive: true });
      folder.keepApart();
      const isBack = existsSync(own);
      const engine = app.downloads;
      app.downloads = "Elsewhere";
      const moved = folder.readPersonFolder();
      folder.keepApart();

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
    await WebViewEngineFolderTests.runAsync((app, folder, _logged, profile) => {
      app.downloads = profile;

      folder.keepApart();

      Assert.isFalse(folder.isOnOtherDrive);
      return Promise.resolve();
    });
  }

  @TestMethod
  public async leavesTheEnginesFolderAsItIsWhenItsOwnCannotBeUsedAndLogsThatOnce(): Promise<void> {
    await WebViewEngineFolderTests.runAsync(async (app, folder, logged, profile) => {
      await writeFile(join(profile, "downloads"), "a file");

      folder.keepApart();
      folder.keepApart();

      Assert.areEqual("Downloads||Downloads", [app.downloads, folder.path, folder.readPersonFolder()].join("|"));
      Assert.areEqual(1, logged.length);
      Assert.isTrue(logged[0]?.startsWith("The engine keeps the first moments of web views' downloads in the Downloads folder, since the app's own folder can't be used: ") === true);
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
    const folder = new WebViewEngineFolder({
      getPath: () => {
        throw new Error("no profile");
      },
      setPath: () => undefined
    }, t => logged.push(t));

    Assert.areEqual(0, folder.list().length);
    Assert.areEqual("A file the engine left of a web view's download could not be removed: Error: no profile", logged.join());
  }

  private static async runAsync(run: (app: FakeApplicationHost, folder: WebViewEngineFolder, logged: string[], profile: string) => Promise<void>): Promise<void> {
    const profile = await FolderCreation.createTemporaryAsync("desktop-engine-folder-");
    try {
      const app = new FakeApplicationHost(true, false);
      app.sessionData = profile;
      const logged: string[] = [];
      await run(app, new WebViewEngineFolder(app, t => logged.push(t)), logged, profile);
    }
    finally {
      await rm(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }
}
