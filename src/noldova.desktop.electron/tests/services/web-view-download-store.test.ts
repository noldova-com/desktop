/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rmSync } from "node:fs";
import { link, readdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { FolderCreation } from "@noldova/desktop.runtime";

import type { IWebViewDownloadFiles } from "../../src/interfaces/i-web-view-download-files.js";
import { WebViewDownloadName } from "../../src/models/web-view-download-name.js";
import { WebViewDownloadStore } from "../../src/services/web-view-download-store.js";

@TestClass
export class WebViewDownloadStoreTests {
  @TestMethod
  public async keepsAFileAnotherProgramCreatesUnderTheChosenNameJustBeforeItsOwnIsPutThere(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
      const racing = async (from: string, to: string): Promise<void> => {
        if (basename(to) === "report.pdf")
          await writeFile(to, "another program's", { flag: "wx" });
        await link(from, to);
      };
      const store = await WebViewDownloadStoreTests.createAsync(folder, racing);

      const path = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t));
      await store.removeAsync();

      Assert.areEqual(join(folder, "report (1).pdf"), path);
      Assert.areEqual("another program's|downloaded", await WebViewDownloadStoreTests.readAsync(folder, "report.pdf", "report (1).pdf"));
      Assert.areEqual(store.path, marks.join(","));
      Assert.areEqual(2, (await readdir(folder)).length);
    });
  }

  @TestMethod
  public async copiesWithoutReplacingWhereTheFolderTakesNoLinksAndMarksTheCopy(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
      await writeFile(join(folder, "report.pdf"), "taken");
      const store = await WebViewDownloadStoreTests.createAsync(folder, () => Promise.reject(new Error("ENOTSUP")));

      const path = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t));
      store.remove();

      Assert.areEqual(join(folder, "report (1).pdf"), path);
      Assert.areEqual("taken|downloaded", await WebViewDownloadStoreTests.readAsync(folder, "report.pdf", "report (1).pdf"));
      Assert.areEqual([store.path, path].join(","), marks.join(","));
      Assert.areEqual(2, (await readdir(folder)).length);
    });
  }

  @TestMethod
  public async triesNoOtherNameAndNoCopyOnceItIsAbandoned(): Promise<void> {
    for (const code of ["EEXIST", "ENOTSUP"])
      await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
        const tried: string[] = [];
        const store = await WebViewDownloadStoreTests.createAsync(folder, (_from, to) => {
          tried.push(to);
          store.abandon();
          return Promise.reject(Object.assign(new Error(code), { code }));
        });

        const path = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t));
        await store.removeAsync();

        Assert.isNull(path);
        Assert.areEqual(join(folder, "report.pdf"), tried.join(","));
        Assert.areEqual(0, (await readdir(folder)).length);
      });
  }

  @TestMethod
  public async keepsTheFileTheSystemWasAlreadyPuttingInPlaceWhenItWasAbandoned(): Promise<void> {
    for (const takesLinks of [true, false])
      await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
        const store = await WebViewDownloadStoreTests.createAsync(folder, async (from, to) => {
          if (!takesLinks)
            throw new Error("ENOTSUP");
          store.abandon();
          await link(from, to);
        });

        const path = await store.publishAsync(t => {
          if (t !== store.path)
            store.abandon();
          return WebViewDownloadStoreTests.markAsync(marks, t);
        });
        await store.removeAsync();

        Assert.areEqual(join(folder, "report.pdf"), path);
        Assert.areEqual((takesLinks ? [store.path] : [store.path, path]).join(","), marks.join(","));
        Assert.areEqual("downloaded", await WebViewDownloadStoreTests.readAsync(folder, "report.pdf"));
        Assert.areEqual(1, (await readdir(folder)).length);
      });
  }

  @TestMethod
  public async keepsWhatAnotherProgramSavedInPlaceWhileALinkWasDelayedAndItWasAbandoned(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async folder => {
      const store = await WebViewDownloadStoreTests.createAsync(folder, async (from, to) => {
        await link(from, to);
        await writeFile(to, "edited in place", { flag: "r+" });
        store.abandon();
      });

      await store.publishAsync(() => Promise.resolve());
      await store.removeAsync();

      Assert.areEqual("edited in place", await WebViewDownloadStoreTests.readAsync(folder, "report.pdf"));
      Assert.areEqual(1, (await readdir(folder)).length);
    });
  }

  @TestMethod
  public async keepsAnotherProgramsFileThatReplacedItsCopyBeforeItWasAbandoned(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async folder => {
      const other = join(folder, "other.pdf");
      await writeFile(other, "another program's");
      const store = await WebViewDownloadStoreTests.createAsync(folder, () => Promise.reject(new Error("ENOTSUP")));

      await store.publishAsync(async t => {
        if (t === store.path)
          return;
        await rename(other, t);
        store.abandon();
      });
      await store.removeAsync();

      Assert.areEqual("another program's", await WebViewDownloadStoreTests.readAsync(folder, "report.pdf"));
      Assert.areEqual(1, (await readdir(folder)).length);
    });
  }

  @TestMethod
  public async createsTheDownloadsFolderWhenItIsMissing(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
      const missing = join(folder, "Downloads");
      const store = await WebViewDownloadStoreTests.createAsync(missing, link);

      const path = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t));

      Assert.areEqual(join(missing, "report.pdf"), path);
    });
  }

  private static async createAsync(folder: string, linkAsync: IWebViewDownloadFiles["link"]): Promise<WebViewDownloadStore> {
    const store = WebViewDownloadStore.create(folder, new WebViewDownloadName("report.pdf"), { link: linkAsync, rm, rmSync });
    await writeFile(store.path, "downloaded");
    return store;
  }

  private static markAsync(marks: string[], path: string): Promise<void> {
    marks.push(path);
    return Promise.resolve();
  }

  private static async readAsync(folder: string, ...names: string[]): Promise<string> {
    return (await Promise.all(names.map(t => readFile(join(folder, t), "utf8")))).join("|");
  }

  private static async runAsync(run: (folder: string, marks: string[]) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-main-process-");
    try {
      await run(folder, []);
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 10, retryDelay: 50 });
    }
  }
}
