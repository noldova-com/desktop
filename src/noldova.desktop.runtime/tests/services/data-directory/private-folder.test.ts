/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { mkdir, readdir, readFile, rename, writeFile } from "node:fs/promises";
import { userInfo } from "node:os";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { UpdateProcess } from "@noldova/desktop.protocol";

import type { IFolderAccess } from "../../../src/interfaces/i-folder-access.js";
import { DataDirectoryReplacedException } from "../../../src/exceptions/data-directory-replaced.exception.js";
import { OwnershipRecord } from "../../../src/models/ownership-record.js";
import { DataDirectory } from "../../../src/services/data-directory/data-directory.js";
import { PrivateFolder } from "../../../src/services/data-directory/private-folder.js";
import { FilePlace } from "../../../src/services/files/file-place.js";
import { OwnershipLock } from "../../../src/services/ownership/ownership-lock.js";
import { OwnershipPlace } from "../../../src/services/ownership/ownership-place.js";
import { OwnershipRecordFile } from "../../../src/services/ownership/ownership-record-file.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { FailedSyncFixture } from "../../fixtures/failed-sync.fixture.js";
import { FolderHandleFixture } from "../../fixtures/folder-handle.fixture.js";
import { OpeningPatchFixture } from "../../fixtures/opening-patch.fixture.js";
import { OwnershipRecordFixture } from "../../fixtures/ownership-record.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";

@TestClass
export class PrivateFolderTests {
  private static readonly CLOSED: { readonly explainAsync: () => Promise<null> } = { explainAsync: () => Promise.resolve(null) };

  @TestMethod
  @TestData(0o755)
  @TestData(0o1700)
  @TestData(0o2700)
  @TestData(0o777)
  public async repairsAnOpenFolderMarkedAsUnfinishedUntilItsRecordIsGoneAndItIsChecked(mode: number): Promise<void> {
    await using folder = await PrivateFolderTests.createWithRecordAsync();
    const handle = new FolderHandleFixture(mode);

    Assert.isNull(await PrivateFolderTests.create(folder.path, handle).closeAsync());

    Assert.areEqual("1700,sync,700,sync,close", handle.steps.join());
    Assert.areEqual(0o700, handle.mode);
    Assert.isNull(await new OwnershipRecordFile(folder.path).readAsync());
  }

  @TestMethod
  public async keepsTheRecordOfAFolderThatWasPrivate(): Promise<void> {
    await using folder = await PrivateFolderTests.createWithRecordAsync();
    const handle = new FolderHandleFixture(0o700);

    Assert.isNull(await PrivateFolderTests.create(folder.path, handle).closeAsync());

    Assert.areEqual("close", handle.steps.join());
    Assert.isNotNull(await new OwnershipRecordFile(folder.path).readAsync());
  }

  @TestMethod
  public async setsTheModeOfAFolderItMadeWhateverTheAccountsMaskLeft(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const handle = new FolderHandleFixture(0o600);

    Assert.isNull(await PrivateFolderTests.create(path.join(folder.path, "data"), handle).closeAsync());

    Assert.areEqual("700,close", handle.steps.join());
  }

  @TestMethod
  @TestData(1, "EPERM: 1700", 0o755, true)
  @TestData(2, "EIO: not flushed", 0o1700, false)
  @TestData(3, "EPERM: 700", 0o1700, false)
  @TestData(4, "EIO: not flushed", 0o1700, false)
  public async leavesTheFolderMarkedAndSaysWhyWhenAStepOfTheRepairFails(step: number, failure: string, mode: number, isRecorded: boolean): Promise<void> {
    await using folder = await PrivateFolderTests.createWithRecordAsync();
    const handle = new FolderHandleFixture(0o755, { [step]: failure });

    Assert.areEqual(PrivateFolderTests.line(folder.path, `Error: ${failure}`), await PrivateFolderTests.create(folder.path, handle).closeAsync());

    Assert.areEqual(mode, handle.mode);
    Assert.areEqual(isRecorded, !Object.isNull(await new OwnershipRecordFile(folder.path).readAsync()));
  }

  @TestMethod
  public async leavesTheFolderMarkedWhenTheRecordCannotBeEmptiedOrIsStillThere(): Promise<void> {
    await using folder = await PrivateFolderTests.createWithRecordAsync();
    const emptying = mock.method(OwnershipRecordFile.prototype, "emptyAsync", () => Promise.reject(new Error("EBUSY: in use")));
    const handles = [new FolderHandleFixture(0o755), new FolderHandleFixture(0o755)] as const;
    const lines: (string | null)[] = [];
    try {
      lines.push(await PrivateFolderTests.create(folder.path, handles[0]).closeAsync());
      emptying.mock.mockImplementation(() => Promise.resolve());
      lines.push(await PrivateFolderTests.create(folder.path, handles[1]).closeAsync());
    }
    finally {
      emptying.mock.restore();
    }

    Assert.areEqual(["Error: EBUSY: in use", "an earlier record of its runtime is still there"].map(t => PrivateFolderTests.line(folder.path, t)).join("\n"), lines.join("\n"));
    Assert.areEqual("1700,close|1700,close", handles.map(t => t.steps.join()).join("|"));
  }

  @TestMethod
  @TestData(1, "1700,sync,close", 0)
  @TestData(2, "1700,sync,700,sync,1700,sync,close", 0)
  @TestData(2, "1700,sync,700,sync,1700,close", 5)
  public async marksTheFolderAgainWhenOthersKeepAccessAndHoldsNoRecordEvenWhenThatFails(check: number, steps: string, failing: number): Promise<void> {
    await using folder = await PrivateFolderTests.createWithRecordAsync();
    const handle = new FolderHandleFixture(0o755, { [failing]: "EPERM: 1700" });
    let checks = 0;
    const access = { explainAsync: () => Promise.resolve(++checks === check ? "0: group:everyone allow list" : null) };

    const line = await PrivateFolderTests.create(folder.path, handle, access).closeAsync();

    const isMarked = failing === 0;
    Assert.areEqual(PrivateFolderTests.line(folder.path, `0: group:everyone allow list${isMarked ? String.empty : "; marking it as unfinished again failed: Error: EPERM: 1700"}`), line);
    Assert.areEqual(steps, handle.steps.join());
    Assert.areEqual(isMarked ? 0o1700 : 0o700, handle.mode);
    Assert.isNull(await new OwnershipRecordFile(folder.path).readAsync());
  }

  @TestMethod
  @TestData(0, false)
  @TestData(1, false)
  @TestData(2, false)
  @TestData(3, false)
  @TestData(4, false)
  @TestData(1, true)
  @TestData(2, true)
  public async stopsAndKeepsTheRecordOfTheFolderThatTookThePlaceOfTheOneItRepairs(held: number, dropsMark: boolean): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const data = path.join(folder.path, "data");
    const next = path.join(folder.path, "next");
    const aside = path.join(folder.path, "aside");
    await PrivateFolderTests.writeRecordAsync(data);
    await PrivateFolderTests.writeRecordAsync(next);
    const swapAsync = async (step: number): Promise<void> => {
      if (step !== held)
        return;
      await rename(data, aside);
      await rename(next, data);
    };
    const handle = new FolderHandleFixture(0o755, {}, t => dropsMark ? t & 0o777 : t);
    handle.onStep = swapAsync;
    const second = new FolderHandleFixture(0o700);

    const repair = new PrivateFolder(data, PrivateFolderTests.CLOSED, FolderHandleFixture.USER, async t => {
      await handle.openAsync(t);
      await swapAsync(0);
      return handle;
    });
    await Assert.throwsAsync(() => repair.closeAsync(), DataDirectoryReplacedException);
    const secondLine = await PrivateFolderTests.create(data, second).closeAsync();

    Assert.isNull(secondLine);
    Assert.areEqual("close", second.steps.join());
    Assert.isNotNull(await new OwnershipRecordFile(data).readAsync());
    const marked = dropsMark ? 0o700 : 0o1700;
    Assert.areEqual(held === 0 ? 0o755 : marked, handle.mode);
    Assert.areEqual(held < 2, !Object.isNull(await new OwnershipRecordFile(aside).readAsync()));
  }

  @TestMethod
  public async stopsWhenTheFolderIsGoneAlsoWhenTheMarkCannotBeSetAgain(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const data = await PrivateFolderTests.writeRecordAsync(path.join(folder.path, "data"));
    const handle = new FolderHandleFixture(0o755, { 5: "EPERM: 1700" });
    handle.onStep = step => step === 4 ? rename(data, path.join(folder.path, "aside")) : Promise.resolve();
    const repair = PrivateFolderTests.create(data, handle);

    await Assert.throwsAsync(() => repair.closeAsync(), DataDirectoryReplacedException);

    Assert.areEqual("1700,sync,700,sync,1700,close", handle.steps.join());
    Assert.areEqual(await FilePlace.readAsync(path.join(folder.path, "aside")), repair.place);
  }

  @TestMethod
  public async keepsBothFoldersContentsWhenAnotherTakesItsPlaceWhileTheRecordIsOpened(): Promise<void> {
    for (const isAfterReading of [false, true]) {
      await using folder = await TemporaryFolderFixture.createAsync();
      const data = await PrivateFolderTests.writeRecordAsync(path.join(folder.path, "data"));
      const next = await PrivateFolderTests.writeRecordAsync(path.join(folder.path, "next"));
      const aside = path.join(folder.path, "aside");
      const texts = await Promise.all([data, next].map(t => readFile(path.join(t, "ownership", "holder.json"), "utf8")));
      const swapAsync = async (): Promise<void> => {
        await rename(data, aside);
        await rename(next, data);
      };
      const handle = new FolderHandleFixture(0o755);
      let checks = 0;
      const access = { explainAsync: async () => {
        if (isAfterReading && ++checks === 1)
          await swapAsync();
        return null;
      } };
      using opening = isAfterReading ? null : new OpeningPatchFixture(path.join(data, "ownership", "holder.json"), swapAsync);

      await Assert.throwsAsync(() => PrivateFolderTests.create(data, handle, access).closeAsync(), DataDirectoryReplacedException);

      Assert.areEqual(isAfterReading, Object.isNull(opening));
      Assert.areEqual(0o1700, handle.mode);
      Assert.areEqual([isAfterReading ? String.empty : texts[0], texts[1]].join("|"),
        (await Promise.all([aside, data].map(t => readFile(path.join(t, "ownership", "holder.json"), "utf8")))).join("|"));
    }
  }

  @TestMethod
  public async leavesTheFolderMarkedWhenTheEmptiedRecordCannotBeWrittenToTheDisk(): Promise<void> {
    await using folder = await PrivateFolderTests.createWithRecordAsync();
    const handle = new FolderHandleFixture(0o755);
    using syncing = await FailedSyncFixture.createAsync(path.join(folder.path, "probe"), "EIO: not flushed");

    const line = await PrivateFolderTests.create(folder.path, handle).closeAsync();

    Assert.areEqual(1, syncing.count);
    Assert.areEqual(PrivateFolderTests.line(folder.path, "Error: EIO: not flushed"), line);
    Assert.areEqual("1700,close", handle.steps.join());
    Assert.isFalse(OwnershipLock.isOwned(new DataDirectory(folder.path)));
  }

  @TestMethod
  public async leavesTheRecordOfASecondStartThatTookTheDirectoryAfterTheRepairReadTheEarlierOne(): Promise<void> {
    await using folder = await PrivateFolderTests.createWithRecordAsync();
    const file = path.join(folder.path, "ownership", "holder.json");
    const whole = (await readFile(file, "utf8")).replace("first", "second");
    const torn = whole.slice(0, 20);
    const acquire = OwnershipLock.acquire.bind(OwnershipLock);
    const second = acquire(new DataDirectory(folder.path));
    const handles = [new FolderHandleFixture(0o755), new FolderHandleFixture(0o755)] as const;
    const lines: (string | null)[] = [];
    const texts: string[] = [];
    const taking = mock.method(OwnershipLock, "acquire", (directory: DataDirectory) => {
      writeFileSync(file, whole);
      return acquire(directory);
    });
    try {
      lines.push(await PrivateFolderTests.create(folder.path, handles[0]).closeAsync());
      texts.push(await readFile(file, "utf8"));
      taking.mock.mockImplementation(directory => {
        writeFileSync(file, torn);
        second.release();
        return acquire(directory);
      });
      lines.push(await PrivateFolderTests.create(folder.path, handles[1]).closeAsync());
      texts.push(await readFile(file, "utf8"));
    }
    finally {
      taking.mock.restore();
      second.release();
    }

    Assert.isTrue(lines[0]?.includes("DataDirectoryOwnedException") === true, String(lines[0]));
    Assert.isNull(lines[1]);
    Assert.areEqual([whole, torn].join("|"), texts.join("|"));
    Assert.areEqual("1700,close|1700,sync,700,sync,close", handles.map(t => t.steps.join()).join("|"));
  }

  @TestMethod
  public async leavesTheFolderMarkedForASecondRepairAndARetryUntilTheEmptiedRecordIsOnTheDisk(): Promise<void> {
    await using folder = await PrivateFolderTests.createWithRecordAsync();
    const handles = [1, 2, 3, 4].map(() => new FolderHandleFixture(0o755));
    const release = Promise.withResolvers<void>();
    const lines: (string | null)[] = [];
    const closeAsync = async (index: number): Promise<void> => {
      lines[index] = await PrivateFolderTests.create(folder.path, handles[index] ?? new FolderHandleFixture(0o755)).closeAsync();
    };
    const syncing = await FailedSyncFixture.createAsync(path.join(folder.path, "probe"), "EIO: not flushed");
    try {
      syncing.heldUntil = release.promise;
      const first = closeAsync(0);
      await syncing.firstCall;
      Assert.areEqual(String.empty, await new OwnershipRecordFile(folder.path).readTextAsync());
      await closeAsync(1);
      release.resolve();
      await first;
      await closeAsync(2);
    }
    finally {
      release.resolve();
      syncing[Symbol.dispose]();
    }
    await closeAsync(3);

    const failure = PrivateFolderTests.line(folder.path, "Error: EIO: not flushed");
    Assert.areEqual(failure, lines[0]);
    Assert.isTrue(lines[1]?.includes("DataDirectoryOwnedException") === true, String(lines[1]));
    Assert.areEqual(failure, lines[2]);
    Assert.isNull(lines[3]);
    Assert.areEqual("1700,close|1700,close|1700,close|1700,sync,700,sync,close", handles.map(t => t.steps.join()).join("|"));
  }

  @TestMethod
  public async stopsWhenAnotherOwnershipFileTakesThePlaceOfTheOneItFound(): Promise<void> {
    await using folder = await PrivateFolderTests.createWithRecordAsync();
    const handle = new FolderHandleFixture(0o755);
    const acquire = OwnershipLock.acquire.bind(OwnershipLock);
    const taking = mock.method(OwnershipLock, "acquire", (directory: DataDirectory) => {
      renameSync(directory.ownershipDatabase, path.join(folder.path, "aside.sqlite"));
      return acquire(directory);
    });
    try {
      await Assert.throwsAsync(() => PrivateFolderTests.create(folder.path, handle).closeAsync(), DataDirectoryReplacedException);
    }
    finally {
      taking.mock.restore();
    }

    Assert.areEqual("1700,close", handle.steps.join());
    Assert.isNotNull(await new OwnershipRecordFile(folder.path).readAsync());
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async keepsTheRecordOfANewOwnerWhoseOwnershipFileArrivesWhileTheRepairOpensTheRecord(): Promise<void> {
    await using folder = await PrivateFolderTests.createWithRecordAsync();
    const directory = new DataDirectory(folder.path);
    const file = path.join(folder.path, "ownership", "holder.json");
    const other = (await readFile(file, "utf8")).replace("first", "other");
    const handle = new FolderHandleFixture(0o755);
    const acquire = OwnershipLock.acquire.bind(OwnershipLock);
    const owners: OwnershipLock[] = [];
    const openings: OpeningPatchFixture[] = [];
    const taking = mock.method(OwnershipLock, "acquire", (taken: DataDirectory) => {
      const lock = acquire(taken);
      openings.push(new OpeningPatchFixture(file, async () => {
        await rename(directory.ownershipDatabase, path.join(folder.path, "aside.sqlite"));
        owners.push(acquire(directory));
        await writeFile(file, other);
      }));
      return lock;
    });
    try {
      await Assert.throwsAsync(() => PrivateFolderTests.create(folder.path, handle).closeAsync(), DataDirectoryReplacedException);
    }
    finally {
      taking.mock.restore();
      openings.forEach(t => t[Symbol.dispose]());
    }

    Assert.areEqual("1700,close", handle.steps.join());
    Assert.areEqual(other, await readFile(file, "utf8"));
    Assert.areEqual("true", owners.map(t => t.isHeld).join());
    owners.forEach(t => t.release());
  }

  @TestMethod
  public async keepsWhatTakesThePlaceOfTheRecordAfterTheRepairReadIt(): Promise<void> {
    await using folder = await PrivateFolderTests.createWithRecordAsync();
    const file = path.join(folder.path, "ownership", "holder.json");
    const aside = path.join(folder.path, "aside.json");
    const text = await readFile(file, "utf8");
    const acquire = OwnershipLock.acquire.bind(OwnershipLock);
    const taking = mock.method(OwnershipLock, "acquire", (directory: DataDirectory) => {
      renameSync(file, aside);
      mkdirSync(file);
      writeFileSync(path.join(file, "deeds.txt"), "mine");
      return acquire(directory);
    });
    try {
      Assert.isNull(await PrivateFolderTests.create(folder.path, new FolderHandleFixture(0o755)).closeAsync());
    }
    finally {
      taking.mock.restore();
    }

    Assert.areEqual("mine", await readFile(path.join(file, "deeds.txt"), "utf8"));
    Assert.areEqual(text, await readFile(aside, "utf8"));
    Assert.isFalse(OwnershipLock.isOwned(new DataDirectory(folder.path)));
  }

  @TestMethod
  public async stopsWhenAnotherFolderTakesItsPlaceBeforeItLooksForTheOwnershipFile(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const data = await PrivateFolderTests.writeRecordAsync(path.join(folder.path, "data"));
    const next = await PrivateFolderTests.writeRecordAsync(path.join(folder.path, "next"));
    const handle = new FolderHandleFixture(0o755);
    const readAsync = OwnershipPlace.readAsync.bind(OwnershipPlace);
    const reading = mock.method(OwnershipPlace, "readAsync", async (directory: DataDirectory) => {
      await rename(data, path.join(folder.path, "aside"));
      await rename(next, data);
      return await readAsync(directory);
    });
    try {
      await Assert.throwsAsync(() => PrivateFolderTests.create(data, handle).closeAsync(), DataDirectoryReplacedException);
    }
    finally {
      reading.mock.restore();
    }

    Assert.areEqual("1700,close", handle.steps.join());
    Assert.isNotNull(await new OwnershipRecordFile(data).readAsync());
    Assert.isFalse(OwnershipLock.isOwned(new DataDirectory(data)));
  }

  @TestMethod
  public async stopsWhenAnotherFolderTakesItsPlaceBeforeItHoldsTheDirectory(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const data = await PrivateFolderTests.writeRecordAsync(path.join(folder.path, "data"));
    const next = await PrivateFolderTests.writeRecordAsync(path.join(folder.path, "next"));
    const aside = path.join(folder.path, "aside");
    const handle = new FolderHandleFixture(0o755);
    const acquire = OwnershipLock.acquire.bind(OwnershipLock);
    const taking = mock.method(OwnershipLock, "acquire", (directory: DataDirectory) => {
      renameSync(data, aside);
      renameSync(next, data);
      return acquire(directory);
    });
    try {
      await Assert.throwsAsync(() => PrivateFolderTests.create(data, handle).closeAsync(), DataDirectoryReplacedException);
    }
    finally {
      taking.mock.restore();
    }

    Assert.areEqual("1700,close", handle.steps.join());
    Assert.isNotNull(await new OwnershipRecordFile(data).readAsync());
    Assert.isNotNull(await new OwnershipRecordFile(aside).readAsync());
  }

  @TestMethod
  public async keepsWhateverElseIsInThePlaceOfTheRecord(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const root = await PrivateFolderTests.writeRecordAsync(path.join(folder.path, "populated"));
    await writeFile(path.join(root, "ownership", "deeds.txt"), "mine");
    const other = path.join(folder.path, "file");
    await mkdir(other);
    await writeFile(path.join(other, "ownership"), "mine");

    Assert.isNull(await PrivateFolderTests.create(root, new FolderHandleFixture(0o755)).closeAsync());
    Assert.isNull(await PrivateFolderTests.create(other, new FolderHandleFixture(0o755)).closeAsync());

    Assert.areEqual("deeds.txt,holder.json", (await readdir(path.join(root, "ownership"))).sort().join());
    Assert.areEqual("mine", await readFile(path.join(root, "ownership", "deeds.txt"), "utf8"));
    Assert.areEqual("mine", await readFile(path.join(other, "ownership"), "utf8"));
  }

  @TestMethod
  public async saysWhichRightsTheDiskKeptOrThatTheFolderIsAnothers(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const others = new FolderHandleFixture(0o700);
    others.user = 0;

    Assert.areEqual(PrivateFolderTests.line(folder.path, "its rights stayed 777"), await PrivateFolderTests.create(folder.path, new FolderHandleFixture(0o777, {}, () => 0o777)).closeAsync());
    Assert.areEqual(PrivateFolderTests.line(folder.path, "it belongs to another user"), await PrivateFolderTests.create(folder.path, others).closeAsync());
  }

  @TestMethod
  @TestData(0o700, true)
  @TestData(0o1700, false)
  @TestData(0o755, false)
  @TestData(0o4700, false)
  public async countsOnlyAFinishedFolderAsPrivate(mode: number, isPrivate: boolean): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const handle = new FolderHandleFixture(mode);

    Assert.areEqual(isPrivate ? await FilePlace.readAsync(folder.path) : null, await PrivateFolderTests.create(folder.path, handle).readPrivatePlaceAsync());

    Assert.areEqual("close", handle.steps.join());
  }

  @TestMethod
  public async triesWhetherTheDiskKeepsTheMarkAndLeavesNothingBehind(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const ownership = path.join(folder.path, "ownership");
    await mkdir(ownership);

    Assert.areEqual(process.platform !== "win32", await new PrivateFolder(folder.path, PrivateFolderTests.CLOSED).keepsMarkAsync());

    Assert.areEqual(0, (await readdir(ownership)).length);
  }

  private static create(folder: string, handle: FolderHandleFixture, access: IFolderAccess = PrivateFolderTests.CLOSED): PrivateFolder {
    return new PrivateFolder(folder, access, FolderHandleFixture.USER, t => handle.openAsync(t));
  }

  private static async createWithRecordAsync(): Promise<TemporaryFolderFixture> {
    const folder = await TemporaryFolderFixture.createAsync();
    await PrivateFolderTests.writeRecordAsync(folder.path);
    return folder;
  }

  private static async writeRecordAsync(root: string): Promise<string> {
    await mkdir(root, { recursive: true });
    await OwnershipRecordFixture.writeAsync(root, PrivateFolderTests.record(await FilePlace.readAsync(root)));
    return root;
  }

  private static record(folder: string): OwnershipRecord {
    return new OwnershipRecord(new UpdateProcess(4_100, 1_000, 1_010, "runtime"), userInfo().uid, "/opt/app", folder, "0:0", "first");
  }

  private static line(folder: string, reason: string): string {
    return `The data folder ${folder} could not be made private to its user: ${reason}`;
  }
}
