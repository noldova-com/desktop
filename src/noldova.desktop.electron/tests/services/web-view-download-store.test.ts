/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdirSync, renameSync, rmSync, rmdirSync, symlinkSync, writeFileSync } from "node:fs";
import { link, open, readdir, readFile, rm, rmdir, stat, statfs, writeFile } from "node:fs/promises";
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
  public async removesItsFileAndFolderWhenTheBrowserPutsTheFileThereDuringTheRemoval(): Promise<void> {
    for (const isQuitting of [false, true])
      await WebViewDownloadStoreTests.runAsync(async folder => {
        let removals = 0;
        const store: WebViewDownloadStore = await WebViewDownloadStoreTests.createAsync(folder, link, {
          rmdir: async path => {
            removals += 1;
            if (removals === 1)
              await writeFile(store.path, "late");
            await rmdir(path);
          },
          rmdirSync: path => {
            removals += 1;
            if (removals === 1)
              writeFileSync(store.path, "late");
            rmdirSync(path);
          }
        });

        await WebViewDownloadStoreTests.removeAsync(store, isQuitting);

        Assert.areEqual(2, removals);
        Assert.areEqual(0, (await readdir(folder)).length);
      });
  }

  @TestMethod
  public async waitsForTheBrowserToPutItsFileThereBeforeItRemovesTheFolderButNotForever(): Promise<void> {
    for (const arrival of [2, 0]) {
      await WebViewDownloadStoreTests.runAsync(async folder => {
        let waits = 0;
        let removals = 0;
        const store: WebViewDownloadStore = await WebViewDownloadStoreTests.createAsync(folder, link, {
          rmdir: async path => {
            removals += 1;
            await rmdir(path);
          }
        }, async () => {
          waits += 1;
          if (waits === arrival)
            await writeFile(store.path, "late");
        });
        await rm(store.path);

        await store.removeAsync();

        Assert.areEqual(`${arrival > 0 ? arrival : 39} 1`, `${waits} ${removals}`);
        Assert.areEqual(0, (await readdir(folder)).length);
      });
    }
  }

  @TestMethod
  public async endsQuietlyWhenTheAppQuitsAndRemovesItsFolderDuringTheRemoval(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async folder => {
      const store: WebViewDownloadStore = await WebViewDownloadStoreTests.createAsync(folder, link, {
        rmdir: async path => {
          store.remove();
          await rmdir(path);
        }
      });

      await store.removeAsync();

      Assert.areEqual(0, (await readdir(folder)).length);
    });
  }

  @TestMethod
  public async leavesFilesWhoseNamesOnlyLookLikeItsOwn(): Promise<void> {
    for (const isQuitting of [false, true])
      await WebViewDownloadStoreTests.runAsync(async folder => {
        const store = WebViewDownloadStore.create(folder, new WebViewDownloadName("caf\u00e9.pdf"),
          { link, stat, statfs, open, renameSync, rm, rmSync, rmdir, rmdirSync, waitSync: () => undefined }, () => Promise.resolve());
        const own = dirname(store.path);
        for (const name of ["caf\u00e9.pdf", "cafe\u0301.pdf", "._other.pdf"])
          await writeFile(join(own, name), name);
        const written = (await readdir(own)).length;

        await WebViewDownloadStoreTests.removeAsync(store, isQuitting);

        Assert.areEqual(written - 1, (await readdir(own)).length);
        Assert.areEqual("._other.pdf", await readFile(join(own, "._other.pdf"), "utf8"));
      });
  }

  @TestMethod
  public async leavesAFileSomeoneElseAddsJustBeforeItsFolderIsRemoved(): Promise<void> {
    for (const isQuitting of [false, true])
      await WebViewDownloadStoreTests.runAsync(async folder => {
        const other = (path: string): string => join(path, "other.txt");
        const store = await WebViewDownloadStoreTests.createAsync(folder, link, {
          rmdir: async path => {
            await writeFile(other(path), "another program's");
            await rmdir(path);
          },
          rmdirSync: path => {
            writeFileSync(other(path), "another program's");
            rmdirSync(path);
          }
        });

        await WebViewDownloadStoreTests.removeAsync(store, isQuitting);

        Assert.areEqual("other.txt", (await readdir(dirname(store.path))).join(","));
        Assert.areEqual("another program's", await readFile(other(dirname(store.path)), "utf8"));
      });
  }

  @TestMethod
  public async leavesWhatIsInItsFoldersPlaceOnceThatIsAnotherFolderOrALinkToOne(): Promise<void> {
    for (const isLink of [false, true])
      for (const isQuitting of [false, true])
        await WebViewDownloadStoreTests.runAsync(async folder => {
          const store = await WebViewDownloadStoreTests.createAsync(folder, link);
          WebViewDownloadStoreTests.replaceFolder(folder, store, isLink);

          await WebViewDownloadStoreTests.removeAsync(store, isQuitting);

          Assert.areEqual("another program's", await readFile(store.path, "utf8"));
          Assert.areEqual("downloaded", await readFile(join(folder, "moved", "report.pdf"), "utf8"));
        });
  }

  @TestMethod
  public async neverMarksOrMovesAFileFromAnotherFolderInItsFoldersPlace(): Promise<void> {
    for (const moment of ["before", "mark", "move"])
      await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
        const replace = (at: string): void => {
          if (at === moment)
            WebViewDownloadStoreTests.replaceFolder(folder, store, true);
        };
        const store = await WebViewDownloadStoreTests.createAsync(folder, WebViewDownloadStoreTests.refuseLinkAsync, {
          open: (path, flags) => {
            replace("move");
            return open(path, flags);
          }
        });
        replace("before");

        const failure = await store.publishAsync(async t => {
          await WebViewDownloadStoreTests.markAsync(marks, t);
          replace("mark");
        }).catch((error: unknown) => String(error));
        await store.removeAsync();

        Assert.areEqual(`WebViewDownloadFolderReplacedException: Another folder is in the place of the download's own: ${dirname(store.path)}`, failure);
        Assert.areEqual(moment === "before" ? 0 : 1, marks.length);
        Assert.isNull(store.keptPath);
        Assert.areEqual("another program's", await readFile(store.path, "utf8"));
        Assert.isFalse((await readdir(folder)).includes("report.pdf"));
      });
  }

  @TestMethod
  public async triesToRemoveItsFileAgainWhenTheAppQuitsWhileAnotherProgramHoldsIt(): Promise<void> {
    for (const failures of [2, 100])
      await WebViewDownloadStoreTests.runAsync(async folder => {
        const waits: number[] = [];
        const store = await WebViewDownloadStoreTests.createAsync(folder, link, {
          rmSync: (path, options) => {
            if (waits.length < failures)
              throw Object.assign(new Error("EBUSY"), { code: "EBUSY" });
            rmSync(path, options);
          },
          waitSync: t => void waits.push(t)
        });

        const failure = await WebViewDownloadStoreTests.removeAsync(store, true).then(() => null, (error: unknown) => String(error));

        Assert.areEqual(failures === 2 ? "null 50,50 0" : `Error: EBUSY ${Array<number>(39).fill(50).join(",")} 1`,
          `${String(failure)} ${waits.join(",")} ${(await readdir(folder)).length}`);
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
  public async keepsTheFileTheSystemWasAlreadyPuttingInPlaceWhenItWasAbandoned(): Promise<void> {
    for (const takesLinks of [true, false])
      await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
        const store = await WebViewDownloadStoreTests.createAsync(folder, async (from, to) => {
          if (!takesLinks)
            throw new Error("ENOTSUP");
          store.abandon();
          await link(from, to);
        }, {
          renameSync: (from, to) => {
            store.abandon();
            renameSync(from, to);
          }
        });

        const path = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t));
        await store.removeAsync();

        Assert.areEqual(join(folder, "report.pdf"), path);
        Assert.areEqual(store.path, marks.join(","));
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
  public async keepsAnotherProgramsFileThatReplacedItsReservationBeforeItWasAbandoned(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async folder => {
      const other = join(folder, "other.pdf");
      await writeFile(other, "another program's");
      const store = await WebViewDownloadStoreTests.createAsync(folder, WebViewDownloadStoreTests.refuseLinkAsync, {
        renameSync: (_from, to) => {
          renameSync(other, to);
          store.abandon();
          throw Object.assign(new Error("EBUSY"), { code: "EBUSY" });
        }
      });

      await store.publishAsync(() => Promise.resolve());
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

  @TestMethod
  public async givesAHeldFileItsNameOnlyWhenItIsPublished(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
      const store = await WebViewDownloadStoreTests.createAsync(folder, link, {}, undefined, true);
      const held = basename(store.path);

      const path = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t));
      await store.removeAsync();

      Assert.areEqual("waiting|waiting", `${held}|${marks.map(t => basename(t)).join(",")}`);
      Assert.areEqual(join(folder, "report.pdf"), path);
      Assert.areEqual("report.pdf", (await readdir(folder)).join(","));
    });
  }

  @TestMethod
  public async removesAHeldFileThatIsNeverPublished(): Promise<void> {
    for (const isQuitting of [false, true])
      await WebViewDownloadStoreTests.runAsync(async folder => {
        const store = await WebViewDownloadStoreTests.createAsync(folder, link, {}, undefined, true);

        await WebViewDownloadStoreTests.removeAsync(store, isQuitting);

        Assert.areEqual(0, (await readdir(folder)).length);
      });
  }

  @TestMethod
  public async replacesTheFileThePersonChoseAndCopiesBesideItFirstOnAnotherDrive(): Promise<void> {
    for (const isOtherDrive of [false, true])
      await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
        const chosen = join(folder, "chosen", "mine.pdf");
        mkdirSync(dirname(chosen));
        await writeFile(chosen, "older");
        const copies: string[] = [];
        const store = await WebViewDownloadStoreTests.createAsync(folder, link, {
          open: (path, flags) => {
            if (flags === "wx")
              copies.push(path);
            return open(path, flags);
          },
          renameSync: (from, to) => {
            if (isOtherDrive && dirname(from) === dirname(store.path))
              throw Object.assign(new Error("EXDEV"), { code: "EXDEV" });
            renameSync(from, to);
          }
        });

        const path = await store.publishAsync(async (t, source) => {
          Assert.areEqual("downloaded", await readFile(t, "utf8"));
          marks.push(`${String(source)} ${t}`);
        }, chosen);
        await store.removeAsync();

        Assert.areEqual(chosen, path);
        Assert.areEqual([`null ${store.path}`, ...copies.map(t => `${store.path} ${t}`)].join(","), marks.join(","));
        Assert.areEqual("downloaded", await readFile(chosen, "utf8"));
        Assert.areEqual(isOtherDrive ? dirname(chosen) : String.empty, copies.map(t => dirname(dirname(t))).join(","));
        Assert.areEqual("chosen|mine.pdf", `${(await readdir(folder)).join(",")}|${(await readdir(dirname(chosen))).join(",")}`);
      });
  }

  @TestMethod
  public async leavesNothingBesideTheChosenPlaceWhenTheAppQuitsDuringTheCopy(): Promise<void> {
    for (const moment of ["open", "mark"])
      await WebViewDownloadStoreTests.runAsync(async folder => {
        const chosen = join(folder, "chosen", "mine.pdf");
        mkdirSync(dirname(chosen));
        const quit = (): void => {
          store.abandon();
          store.remove();
        };
        const store = await WebViewDownloadStoreTests.createForAnotherDriveAsync(folder, {
          open: async (path, flags) => {
            const file = await open(path, flags);
            if (flags === "wx" && moment === "open")
              quit();
            return file;
          }
        });
        const marked: (string | null)[] = [];

        const path = await store.publishAsync((_path, source) => {
          marked.push(source);
          if (!Object.isNull(source))
            quit();
          return Promise.resolve();
        }, chosen);

        Assert.isNull(path);
        Assert.areEqual(moment === "open" ? 1 : 2, marked.length);
        Assert.areEqual("chosen|", `${(await readdir(folder)).join(",")}|${(await readdir(dirname(chosen))).join(",")}`);
      });
  }

  @TestMethod
  public async saysTheFileIsSavedAlsoWhenTheCopysFolderStaysAndRemovesThatOnceItCan(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
      const chosen = join(folder, "chosen", "mine.pdf");
      mkdirSync(dirname(chosen));
      const store = await WebViewDownloadStoreTests.createForAnotherDriveAsync(folder, {
        rmdir: path => dirname(path) === dirname(chosen) ? Promise.reject(Object.assign(new Error("EPERM"), { code: "EPERM" })) : rmdir(path)
      });

      const path = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t), chosen);
      const failure = await store.removeAsync().then(() => null, (error: unknown) => String(error));
      const left = [(await readdir(folder)).join(","), (await readdir(dirname(chosen))).length].join(" ");
      store.remove();

      Assert.areEqual(`${chosen} Error: EPERM`, `${String(path)} ${String(failure)}`);
      Assert.areEqual("chosen 2", left);
      Assert.areEqual("mine.pdf", (await readdir(dirname(chosen))).join(","));
    });
  }

  @TestMethod
  public async saysWhyTheCopyFailedAndKeepsTheFileButNoCopy(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
      const chosen = join(folder, "chosen", "mine.pdf");
      mkdirSync(dirname(chosen));
      const store = await WebViewDownloadStoreTests.createForAnotherDriveAsync(folder, {
        open: async (path, flags) => {
          const file = await open(path, flags);
          if (flags === "wx")
            file.writeFile = () => Promise.reject(new Error("ENOSPC"));
          return file;
        }
      });

      const failure = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t), chosen).catch((error: unknown) => String(error));
      await store.removeAsync();

      Assert.areEqual(`Error: ENOSPC ${store.path}`, `${failure} ${String(store.keptPath)}`);
      Assert.areEqual("downloaded", await readFile(store.path, "utf8"));
      Assert.areEqual(0, (await readdir(dirname(chosen))).length);
    });
  }

  @TestMethod
  public async keepsAHeldFileThatNeverGetsItsName(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
      const store = await WebViewDownloadStoreTests.createAsync(folder, link, {
        renameSync: () => {
          throw Object.assign(new Error("EBUSY"), { code: "EBUSY" });
        }
      }, undefined, true);

      const failure = await store.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t)).catch((error: unknown) => String(error));
      await store.removeAsync();

      Assert.areEqual(`Error: EBUSY ${store.path}`, `${failure} ${String(store.keptPath)}`);
      Assert.areEqual("waiting downloaded", `${basename(store.path)} ${await readFile(store.path, "utf8")}`);
    });
  }

  @TestMethod
  public async keepsTheFileWhenItsChosenPlaceTakesNoneAndLeavesTheOlderOneOnceItsWindowClosed(): Promise<void> {
    await WebViewDownloadStoreTests.runAsync(async (folder, marks) => {
      const chosen = join(folder, "mine.pdf");
      await writeFile(chosen, "older");
      const failing = await WebViewDownloadStoreTests.createAsync(folder, link, {
        renameSync: () => {
          throw new Error("EROFS");
        }
      });
      const left = await WebViewDownloadStoreTests.createAsync(folder, link);
      left.abandon();

      const failure = await failing.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t), chosen).catch((error: unknown) => String(error));
      const path = await left.publishAsync(t => WebViewDownloadStoreTests.markAsync(marks, t), chosen);
      await failing.removeAsync();
      await left.removeAsync();

      Assert.areEqual("Error: EROFS", failure);
      Assert.areEqual(failing.path, failing.keptPath);
      Assert.areEqual("downloaded", await readFile(failing.path, "utf8"));
      Assert.isNull(path);
      Assert.areEqual("older", await readFile(chosen, "utf8"));
    });
  }

  private static async removeAsync(store: WebViewDownloadStore, isQuitting: boolean): Promise<void> {
    if (isQuitting)
      store.remove();
    else
      await store.removeAsync();
  }

  private static replaceFolder(folder: string, store: WebViewDownloadStore, isLink: boolean): void {
    const [own, others] = [dirname(store.path), join(folder, "others")];
    renameSync(own, join(folder, "moved"));
    mkdirSync(others);
    writeFileSync(join(others, "report.pdf"), "another program's");
    if (isLink)
      symlinkSync(others, own, "junction");
    else
      renameSync(others, own);
  }

  private static refuseLinkAsync(): Promise<void> {
    return Promise.reject(new Error("ENOTSUP"));
  }

  private static createForAnotherDriveAsync(folder: string, files: Partial<IWebViewDownloadFiles>): Promise<WebViewDownloadStore> {
    return WebViewDownloadStoreTests.createAsync(folder, link, {
      renameSync: (from, to) => {
        if (dirname(dirname(from)) === folder)
          throw Object.assign(new Error("EXDEV"), { code: "EXDEV" });
        renameSync(from, to);
      },
      ...files
    });
  }

  private static async createAsync(folder: string, linkAsync: IWebViewDownloadFiles["link"], files: Partial<IWebViewDownloadFiles> = {},
    waitAsync: (milliseconds: number) => Promise<void> = () => Promise.resolve(), isHeld: boolean = false): Promise<WebViewDownloadStore> {
    const store = WebViewDownloadStore.create(folder, new WebViewDownloadName("report.pdf"), {
      link: linkAsync, open, renameSync, rm, rmSync, rmdir, rmdirSync, stat, statfs, waitSync: () => undefined, ...files
    }, waitAsync, isHeld);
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
