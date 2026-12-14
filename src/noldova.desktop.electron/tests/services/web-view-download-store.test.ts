/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { link, open, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";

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
  public async movesTheWholeFileWithoutReplacingWhereTheFolderTakesNoLinks(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
      await writeFile(join(folder, "report.pdf"), "taken");
      const store = await WebViewDownloadStoreTests.createAsync(folder, WebViewDownloadStoreTests.refuseLinkAsync);

      const path = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t));
      store.remove();

      Assert.areEqual(join(folder, "report (1).pdf"), path);
      Assert.areEqual("taken|downloaded", await WebViewDownloadStoreTests.readAsync(folder, "report.pdf", "report (1).pdf"));
      Assert.areEqual(store.path, marks.join(","));
      Assert.areEqual(2, (await readdir(folder)).length);
    });
  }

  @TestMethod
  public async keepsAFileAnotherProgramCreatesWhileItsOwnIsWrittenToDiskWhereTheFolderTakesNoLinks(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
      const store = await WebViewDownloadStoreTests.createAsync(folder, WebViewDownloadStoreTests.refuseLinkAsync, {
        open: async (path, flags) => {
          await writeFile(join(folder, "report.pdf"), "another program's");
          return await open(path, flags);
        }
      });

      const path = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t));
      await store.removeAsync();

      Assert.areEqual(join(folder, "report (1).pdf"), path);
      Assert.areEqual("another program's|downloaded", await WebViewDownloadStoreTests.readAsync(folder, "report.pdf", "report (1).pdf"));
      Assert.areEqual(2, (await readdir(folder)).length);
    });
  }

  @TestMethod
  public async leavesNoFileWhenTheAppQuitsWhileItsOwnIsWrittenToDisk(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
      const store = await WebViewDownloadStoreTests.createAsync(folder, WebViewDownloadStoreTests.refuseLinkAsync, {
        open: (path, flags) => {
          store.abandon();
          return open(path, flags);
        }
      });

      const path = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t));
      store.remove();

      Assert.isNull(path);
      Assert.areEqual(0, (await readdir(folder)).length);
    });
  }

  @TestMethod
  public async keepsTheWholeFileInItsOwnFolderWhenTheMoveFailsAndNeverDeletesOneAnotherProgramWroteMeanwhile(): Promise<void> {
    for (const other of [String.empty, "another program's"])
      for (const isQuitting of [false, true])
        await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
          const store = await WebViewDownloadStoreTests.createAsync(folder, WebViewDownloadStoreTests.refuseLinkAsync, {
            renameSync: (_from, to) => {
              writeFileSync(to, other);
              throw new Error("ENOSPC");
            }
          });

          const failure = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t)).catch((error: unknown) => String(error));
          if (isQuitting)
            store.remove();
          else
            await store.removeAsync();

          Assert.areEqual("Error: ENOSPC", failure);
          Assert.areEqual(store.path, store.keptPath);
          Assert.areEqual("downloaded", await readFile(store.path, "utf8"));
          Assert.areEqual(other.length === 0 ? String.empty : "report.pdf", (await readdir(folder)).filter(t => !t.startsWith(".download-")).join(","));
        });
  }

  @TestMethod
  public async triesTheMoveAgainWhileAnotherProgramHoldsTheFile(): Promise<void> {
    for (const code of ["EBUSY", "EPERM", "EACCES"])
      await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
        const waits: number[] = [];
        const store = await WebViewDownloadStoreTests.createAsync(folder, WebViewDownloadStoreTests.refuseLinkAsync, {
          renameSync: (from, to) => {
            if (waits.length < 2)
              throw Object.assign(new Error(code), { code });
            renameSync(from, to);
          }
        }, t => {
          waits.push(t);
          return Promise.resolve();
        });

        const path = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t));
        await store.removeAsync();

        Assert.areEqual(join(folder, "report.pdf"), path);
        Assert.areEqual("50,50", waits.join(","));
        Assert.isNull(store.keptPath);
        Assert.areEqual("downloaded", await WebViewDownloadStoreTests.readAsync(folder, "report.pdf"));
        Assert.areEqual(1, (await readdir(folder)).length);
      });
  }

  @TestMethod
  public async keepsTheWholeFileWhenAnotherProgramNeverLetsItGo(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
      let tries = 0;
      const store = await WebViewDownloadStoreTests.createAsync(folder, WebViewDownloadStoreTests.refuseLinkAsync, {
        renameSync: () => {
          tries += 1;
          throw Object.assign(new Error("EBUSY"), { code: "EBUSY" });
        }
      });

      const failure = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t)).catch((error: unknown) => String(error));
      await store.removeAsync();

      Assert.areEqual("Error: EBUSY 40", `${failure} ${tries}`);
      Assert.areEqual(store.path, store.keptPath);
      Assert.areEqual("downloaded", await readFile(store.path, "utf8"));
      Assert.areEqual(1, (await readdir(folder)).length);
    });
  }

  @TestMethod
  public async opensTheFileAgainWhileAnotherProgramHoldsItAndStopsOnceTheAppQuits(): Promise<void> {
    for (const isQuitting of [false, true])
      await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
        let tries = 0;
        const store = await WebViewDownloadStoreTests.createAsync(folder, WebViewDownloadStoreTests.refuseLinkAsync, {
          open: (path, flags) => {
            tries += 1;
            return tries === 1 ? Promise.reject(Object.assign(new Error("EBUSY"), { code: "EBUSY" })) : open(path, flags);
          }
        }, () => {
          if (isQuitting)
            store.abandon();
          return Promise.resolve();
        });

        const path = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t));
        await store.removeAsync();

        Assert.areEqual(isQuitting ? null : join(folder, "report.pdf"), path);
        Assert.areEqual(isQuitting ? 1 : 2, tries);
        Assert.areEqual(isQuitting ? String.empty : "report.pdf", (await readdir(folder)).join(","));
      });
  }

  @TestMethod
  public async neverRemovesAFolderPutInItsReservationsPlaceWhileItWaitsAlsoWhenTheAppQuits(): Promise<void> {
    for (const way of ["next", "quit", "fail"])
      await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
        const taken = join(folder, "report.pdf");
        const replace = (): void => {
          rmSync(taken);
          mkdirSync(taken);
          writeFileSync(join(taken, "sentinel"), "another program's");
        };
        let waits = 0;
        const store = await WebViewDownloadStoreTests.createAsync(folder, WebViewDownloadStoreTests.refuseLinkAsync, {
          renameSync: (from, to) => {
            if (way === "fail") {
              replace();
              throw new Error("ENOSPC");
            }
            if (waits === 0)
              throw Object.assign(new Error("EBUSY"), { code: "EBUSY" });
            renameSync(from, to);
          }
        }, () => {
          waits += 1;
          replace();
          if (way === "quit") {
            store.abandon();
            store.remove();
          }
          return Promise.resolve();
        });

        const path = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t)).catch((error: unknown) => String(error));
        await store.removeAsync();

        Assert.areEqual(new Map<string, string | null>([["next", join(folder, "report (1).pdf")], ["quit", null], ["fail", "Error: ENOSPC"]]).get(way), path);
        Assert.areEqual("another program's", await readFile(join(taken, "sentinel"), "utf8"));
      });
  }

  @TestMethod
  public async triesToRemoveItsReservationAgainAndTheRestWhenItCannot(): Promise<void> {
    for (const failures of [1, 100])
      await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
        let tries = 0;
        const store = await WebViewDownloadStoreTests.createAsync(folder, WebViewDownloadStoreTests.refuseLinkAsync, {
          renameSync: () => {
            store.abandon();
            throw new Error("ENOSPC");
          },
          rm: (path, options) => {
            if (path !== join(folder, "report.pdf"))
              return rm(path, options);
            tries += 1;
            return tries <= failures ? Promise.reject(Object.assign(new Error("EBUSY"), { code: "EBUSY" })) : rm(path, options);
          }
        });
        await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t)).catch(() => undefined);

        const failure = await store.removeAsync().then(() => null, (error: unknown) => String(error));
        const left = (await readdir(folder)).join(",");
        store.remove();

        Assert.areEqual(failures === 1 ? "null 2 " : "Error: EBUSY 40 report.pdf", `${String(failure)} ${tries} ${left}`);
        Assert.areEqual(0, (await readdir(folder)).length);
      });
  }

  @TestMethod
  public async leavesWhatSomeoneElsePutIntoItsOwnFolder(): Promise<void> {
    for (const isQuitting of [false, true])
      await WebViewDownloadStoreTests.runAsync(async folder => {
        const store = await WebViewDownloadStoreTests.createAsync(folder, link);
        const other = join(dirname(store.path), "other.txt");
        await writeFile(other, "another program's");

        if (isQuitting)
          store.remove();
        else
          await store.removeAsync();

        Assert.areEqual("other.txt", (await readdir(dirname(store.path))).join(","));
        Assert.areEqual("another program's", await readFile(other, "utf8"));
      });
  }

  @TestMethod
  public async keepsAFileAnotherProgramWritesUnderItsNameWhileItWaitsToMove(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
      let waits = 0;
      const store = await WebViewDownloadStoreTests.createAsync(folder, WebViewDownloadStoreTests.refuseLinkAsync, {
        renameSync: (from, to) => {
          if (waits === 0)
            throw Object.assign(new Error("EBUSY"), { code: "EBUSY" });
          renameSync(from, to);
        }
      }, async () => {
        waits += 1;
        await writeFile(join(folder, "report.pdf"), "another program's");
      });

      const path = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t));
      await store.removeAsync();

      Assert.areEqual(join(folder, "report (1).pdf"), path);
      Assert.areEqual("another program's|downloaded", await WebViewDownloadStoreTests.readAsync(folder, "report.pdf", "report (1).pdf"));
      Assert.areEqual(2, (await readdir(folder)).length);
    });
  }

  @TestMethod
  public async leavesNoFileWhenTheAppQuitsWhileItWaitsToMove(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
      const left: string[] = [];
      let tries = 0;
      const store = await WebViewDownloadStoreTests.createAsync(folder, WebViewDownloadStoreTests.refuseLinkAsync, {
        renameSync: () => {
          tries += 1;
          throw Object.assign(new Error("EBUSY"), { code: "EBUSY" });
        }
      }, async () => {
        store.abandon();
        store.remove();
        left.push(...await readdir(folder));
      });

      const path = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t));

      Assert.isNull(path);
      Assert.isNull(store.keptPath);
      Assert.areEqual("1 0", `${tries} ${left.length}`);
      Assert.areEqual(0, (await readdir(folder)).length);
    });
  }

  @TestMethod
  public async saysWhyItsNameCouldNotBeTakenAndLeavesNoFile(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
      const [downloads, other] = [join(folder, "Downloads"), join(folder, "other.pdf")];
      await writeFile(other, "other");
      const store = await WebViewDownloadStoreTests.createAsync(downloads, WebViewDownloadStoreTests.refuseLinkAsync, {
        open: async (_path, flags) => {
          await rm(downloads, { recursive: true });
          return await open(other, flags);
        }
      });

      const failure = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t)).catch((error: unknown) => String(error));
      await store.removeAsync();

      Assert.isTrue(String(failure).includes("ENOENT"));
      Assert.areEqual("other.pdf", (await readdir(folder)).join(","));
    });
  }

  @TestMethod
  public async triesNoOtherNameAndNoMoveOnceItIsAbandoned(): Promise<void> {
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
  public async createsTheDownloadsFolderWhenItIsMissing(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
      const missing = join(folder, "Downloads");
      const store = await WebViewDownloadStoreTests.createAsync(missing, link);

      const path = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t));

      Assert.areEqual(join(missing, "report.pdf"), path);
    });
  }

  private static refuseLinkAsync(): Promise<void> {
    return Promise.reject(new Error("ENOTSUP"));
  }

  private static async createAsync(folder: string, linkAsync: IWebViewDownloadFiles["link"], files: Partial<IWebViewDownloadFiles> = {},
    waitAsync: (milliseconds: number) => Promise<void> = () => Promise.resolve()): Promise<WebViewDownloadStore> {
    const store = WebViewDownloadStore.create(folder, new WebViewDownloadName("report.pdf"), { link: linkAsync, open, renameSync, rm, rmSync, ...files }, waitAsync);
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
