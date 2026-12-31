/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { chmod, link, mkdir, readdir, readFile, rename, stat, symlink, writeFile } from "node:fs/promises";
import { userInfo } from "node:os";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { UpdateProcess } from "@noldova/desktop.protocol";
import { DataDirectory } from "@noldova/desktop.runtime";

import { DataDirectoryReplacedException } from "../../../src/exceptions/data-directory-replaced.exception.js";
import { OwnershipRecord } from "../../../src/models/ownership-record.js";
import { FilePlace } from "../../../src/services/files/file-place.js";
import { HeldOwnershipRecord } from "../../../src/services/ownership/held-ownership-record.js";
import { OwnershipRecordFile } from "../../../src/services/ownership/ownership-record-file.js";
import { OwnershipLock } from "../../../src/services/ownership/ownership-lock.js";
import { OwnershipPlace } from "../../../src/services/ownership/ownership-place.js";
import { OwnershipRecorder } from "../../../src/services/ownership/ownership-recorder.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { FailedSyncFixture } from "../../fixtures/failed-sync.fixture.js";
import { LimitedWriteFixture } from "../../fixtures/limited-write.fixture.js";
import { OpeningPatchFixture } from "../../fixtures/opening-patch.fixture.js";
import { OwnershipRecordFixture } from "../../fixtures/ownership-record.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { ReplacedPlaceFixture } from "../../fixtures/replaced-place.fixture.js";

@TestClass
export class OwnershipRecorderTests {
  private static readonly USER: number = userInfo().uid;
  private static readonly STAMP: UpdateProcess = new UpdateProcess(process.pid, 1_000, 1_010, "runtime");
  private static readonly PRESENCE: { readonly stampAsync: () => Promise<readonly UpdateProcess[]> } = { stampAsync: () => Promise.resolve([OwnershipRecorderTests.STAMP]) };
  private static readonly EARLIER: OwnershipRecord = new OwnershipRecord(new UpdateProcess(4_100, 1_000, 1_010, "runtime"), OwnershipRecorderTests.USER, "/opt/app", "0:0", "0:0", "earlier");

  @TestMethod
  public async recordsWhoHoldsTheDirectoryUntilItLetsGo(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(path.join(folder.path, "data"));
    const records = new OwnershipRecordFile(directory.root, OwnershipRecorderTests.USER);
    const found: OwnershipRecord[] = [];

    for (let i = 0; i < 2; i++) {
      using lock = OwnershipLock.acquire(directory);
      const recorder = await OwnershipRecorderTests.createAsync(lock);
      Assert.isNull(await recorder.recordAsync(OwnershipRecorderTests.PRESENCE, true));
      const record = await records.readAsync();
      Assert.isNotNull(record);
      found.push(record);
      await recorder.releaseAsync();
      Assert.isFalse(lock.isHeld);
      Assert.areEqual(String.empty, await records.readTextAsync());
    }

    const [first, second] = found;
    Assert.areEqual(JSON.stringify(OwnershipRecorderTests.STAMP.toJson()), JSON.stringify(first?.process.toJson()));
    Assert.areEqual([OwnershipRecorderTests.USER, "/opt/app", await FilePlace.readAsync(directory.root), await FilePlace.readAsync(directory.ownershipDatabase)].join("|"),
      [first?.user, first?.program, first?.folder, first?.lock].join("|"));
    Assert.areNotEqual(first?.generation, second?.generation);
    Assert.isNull(await records.readAsync());
    Assert.areEqual("holder.json", (await readdir(path.join(directory.root, "ownership"))).join());
  }

  @TestMethod
  public async emptiesAnEarlierRecordOnceItsProcessIsUnknownAndUsesNothingInAFolderThatIsNotPrivate(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "data")));
    const { root } = lock.dataDirectory;
    const records = new OwnershipRecordFile(root);
    const unread = "The runtime could not record that it holds the data directory: the start time or the program of its own process could not be read";
    const attempts: readonly (() => Promise<OwnershipRecorder>)[] = [
      async () => OwnershipRecorderTests.recordAsync(await OwnershipRecorderTests.createAsync(lock), { stampAsync: () => Promise.resolve([]) }, true, unread),
      async () => OwnershipRecorderTests.recordAsync(await OwnershipRecorderTests.createAsync(lock, null), OwnershipRecorderTests.PRESENCE, true, unread),
      async () => OwnershipRecorderTests.recordAsync(await OwnershipRecorderTests.createAsync(lock), OwnershipRecorderTests.PRESENCE, false)
    ];
    const outcomes: boolean[] = [];

    for (const attemptAsync of attempts) {
      await OwnershipRecordFixture.writeAsync(root, OwnershipRecorderTests.EARLIER);
      const recorder = await attemptAsync();
      outcomes.push(Object.isNull(await records.readAsync()));
      await recorder.releaseAsync();
    }

    Assert.areEqual("true,true,false", outcomes.join());
  }

  @TestMethod
  public async saysWhyARecordCannotBeWrittenAndKeepsTheDirectoryWhenItCannotBeEmptied(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "data")));
    const recorder = await OwnershipRecorderTests.createAsync(lock);
    const emptying = mock.method(HeldOwnershipRecord.prototype, "emptyAsync", () => Promise.reject(new Error("EIO: not emptied")));
    try {
      const line = await recorder.recordAsync(OwnershipRecorderTests.PRESENCE, true);
      const failure = await Assert.throwsAsync(() => recorder.releaseAsync(), Error);

      Assert.areEqual("The runtime could not record that it holds the data directory: Error: EIO: not emptied", line);
      Assert.areEqual("EIO: not emptied", failure.message);
      Assert.isTrue(OwnershipLock.isOwned(lock.dataDirectory));
    }
    finally {
      emptying.mock.restore();
    }
  }

  @TestMethod
  public async keepsAFileThatArrivesInThePlaceOfTheRecordBeforeItIsOpenedOrWhileTheProcessIsRead(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const outcomes: string[] = [];

    for (const isBefore of [true, false]) {
      using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, String(isBefore))));
      const { root } = lock.dataDirectory;
      const file = path.join(root, "ownership", "holder.json");
      await OwnershipRecordFixture.writeAsync(root, OwnershipRecorderTests.EARLIER);
      const arriveAsync = async (): Promise<void> => {
        await rename(file, path.join(root, "earlier.json"));
        await writeFile(file, "mine", { mode: 0o600 });
      };
      using opening = isBefore ? new OpeningPatchFixture(file, arriveAsync) : null;
      const recorder = await OwnershipRecorderTests.createAsync(lock);

      const line = await recorder.recordAsync({ stampAsync: async () => {
        await arriveAsync();
        return [OwnershipRecorderTests.STAMP];
      } }, true);
      const arrived = await readFile(file, "utf8");
      await recorder.releaseAsync();

      const earlier = await readFile(path.join(root, "earlier.json"), "utf8");
      outcomes.push([Object.isNull(opening), line === OwnershipRecorderTests.taken(root), arrived, await readFile(file, "utf8"), earlier === JSON.stringify(OwnershipRecorderTests.EARLIER.toJson()), earlier.length].join("|"));
    }

    const { length } = JSON.stringify(OwnershipRecorderTests.EARLIER.toJson());
    Assert.areEqual([`false|true|mine|mine|true|${String(length)}`, "true|true|mine|mine|false|0"].join("\n"), outcomes.join("\n"));
  }

  @TestMethod
  @TestData(3, true)
  @TestData(4, true)
  @TestData(5, true)
  @TestData(6, true)
  @TestData(7, false)
  @TestData(8, false)
  public async stopsOnceAnotherFolderOrLockAloneTookThePlaceOfTheOneItOpened(changed: number, isEarlierKept: boolean): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "data")));
    const { root } = lock.dataDirectory;
    await OwnershipRecordFixture.writeAsync(root, OwnershipRecorderTests.EARLIER);
    using placing = new ReplacedPlaceFixture(t => t >= changed);
    const recorder = await OwnershipRecorderTests.createAsync(lock);

    const failure = await Assert.throwsAsync(() => recorder.recordAsync(OwnershipRecorderTests.PRESENCE, true), DataDirectoryReplacedException);

    Assert.isTrue(placing.count >= changed);
    placing[Symbol.dispose]();
    const kept = (await new OwnershipRecordFile(root).readAsync())?.generation === "earlier";
    await recorder.releaseAsync();
    Assert.isTrue(failure.message.includes(root));
    Assert.areEqual(isEarlierKept, kept);
    Assert.areEqual(isEarlierKept, (await new OwnershipRecordFile(root).readAsync())?.generation === "earlier");
  }

  @TestMethod
  public async stopsAlsoWhenAnotherFolderWasThereOnlyForAMoment(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "data")));
    const { root } = lock.dataDirectory;
    await OwnershipRecordFixture.writeAsync(root, OwnershipRecorderTests.EARLIER);
    using placing = new ReplacedPlaceFixture(t => t === 5);
    const recorder = await OwnershipRecorderTests.createAsync(lock);

    await Assert.throwsAsync(() => recorder.recordAsync(OwnershipRecorderTests.PRESENCE, true), DataDirectoryReplacedException);

    Assert.areEqual(6, placing.count);
    await recorder.releaseAsync();
    Assert.areEqual("earlier", (await new OwnershipRecordFile(root).readAsync())?.generation);
  }

  @TestMethod
  public async changesNoFileThatItOpenedInAnotherFolder(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "data")));
    const { root } = lock.dataDirectory;
    const place = await OwnershipPlace.readAsync(lock.dataDirectory);
    const earlier = new OwnershipRecord(new UpdateProcess(4_100, 1_000, 1_010, "runtime"), OwnershipRecorderTests.USER, "/opt/app", String(place.folder), "0:0", "earlier");
    await OwnershipRecordFixture.writeAsync(root, earlier);
    const recorder = await OwnershipRecorderTests.createAsync(lock);
    const records = new OwnershipRecordFile(root);
    const placing = mock.method(HeldOwnershipRecord.prototype, "isInPlaceAsync", () => Promise.resolve(false));
    try {
      await Assert.throwsAsync(() => recorder.recordAsync(OwnershipRecorderTests.PRESENCE, true), DataDirectoryReplacedException);
      await recorder.releaseAsync();
      await Assert.throwsAsync(() => records.emptyAsync(place), DataDirectoryReplacedException);
    }
    finally {
      placing.mock.restore();
    }

    Assert.areEqual("earlier", (await records.readAsync())?.generation);
  }

  @TestMethod
  @TestData(5, 0)
  @TestData(7, 3)
  public async finishesAShortWriteOrSaysThatTheDiskTakesNoMore(first: number, second: number): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "data")));
    const program = "/opt/\u00e4pp/\u65e5\u672c";
    const recorder = await OwnershipRecorderTests.createAsync(lock, program);
    using writing = await LimitedWriteFixture.createAsync(path.join(folder.path, "probe"), [first, second]);

    const line = await recorder.recordAsync(OwnershipRecorderTests.PRESENCE, true);

    Assert.isNotNull(writing);
    const record = await new OwnershipRecordFile(lock.dataDirectory.root).readAsync();
    Assert.areEqual(second === 0 ? "The runtime could not record that it holds the data directory: Error: the disk takes no more of its record" : null, line);
    Assert.areEqual(second === 0 ? undefined : program, record?.program);
    await recorder.releaseAsync();
    Assert.areEqual(String.empty, await new OwnershipRecordFile(lock.dataDirectory.root).readTextAsync());
  }

  @TestMethod
  public async keepsTheDirectoryWhenTheEmptiedRecordCannotBeWrittenToTheDiskHoweverOftenItIsAsked(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "data")));
    const recorder = await OwnershipRecorderTests.createAsync(lock);
    Assert.isNull(await recorder.recordAsync(OwnershipRecorderTests.PRESENCE, true));
    const failures: string[] = [];
    using syncing = await FailedSyncFixture.createAsync(path.join(folder.path, "probe"), "EIO: not flushed");
    for (let i = 0; i < 2; i++) {
      failures.push((await Assert.throwsAsync(() => recorder.releaseAsync(), Error)).message);
      Assert.isTrue(OwnershipLock.isOwned(lock.dataDirectory));
    }

    Assert.areEqual(1, syncing.count);
    Assert.areEqual("EIO: not flushed", failures[0]);
  }

  @TestMethod
  public async keepsWhateverElseIsInThePlaceOfTheRecordFromStartToExit(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const cases: readonly (readonly [string, string, boolean, (place: string) => Promise<void>])[] = [
      ["a file", "ownership", false, t => writeFile(t, "mine")],
      ["a folder with a file of that name", "ownership/holder.json", false, async t => {
        await mkdir(t, { mode: 0o700 });
        await writeFile(path.join(t, "holder.json"), "mine", { mode: 0o600 });
      }],
      ["a folder of that name in it", "ownership/holder.json", false, t => mkdir(path.join(t, "holder.json"), { recursive: true, mode: 0o700 }).then(() => undefined)],
      ["a folder with other files", "ownership/deeds/first.txt", true, async t => {
        await mkdir(path.join(t, "deeds"), { recursive: true, mode: 0o700 });
        await writeFile(path.join(t, "deeds", "first.txt"), "mine");
      }]
    ];
    const outcomes: string[] = [];

    for (const [index, [name, kept, , arrangeAsync]] of cases.entries()) {
      using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, String(index))));
      const { root } = lock.dataDirectory;
      await arrangeAsync(path.join(root, "ownership"));
      const recorder = await OwnershipRecorderTests.createAsync(lock);
      const line = await recorder.recordAsync(OwnershipRecorderTests.PRESENCE, true);
      const record = await new OwnershipRecordFile(root, OwnershipRecorderTests.USER).readAsync();
      await recorder.releaseAsync();
      outcomes.push([name, existsSync(path.join(root, kept)), !Object.isNull(record), line === (Object.isNull(record) ? OwnershipRecorderTests.taken(root) : null)].join("|"));
    }

    Assert.areEqual(cases.map(([name, , isRecorded]) => [name, true, isRecorded, true].join("|")).join("\n"), outcomes.join("\n"));
  }

  @TestMethod
  public async listsEverythingButItsRecordAndAnEmptyProbeAsUnrelated(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const ownership = path.join(folder.path, "ownership");
    const probe = "holder.json.0f8b2c1e-6a4d-4e2b-9c3f-1a2b3c4d5e6f.tmp";
    const records = new OwnershipRecordFile(folder.path);
    Assert.areEqual(0, (await records.listUnrelatedAsync()).length);
    await OwnershipRecordFixture.emptyAsync(folder.path);
    await mkdir(path.join(ownership, probe));
    await mkdir(path.join(ownership, "holder.json.d"));
    await writeFile(path.join(ownership, "holder.json.bak"), "{");

    Assert.areEqual("ownership/holder.json.bak,ownership/holder.json.d", [...await records.listUnrelatedAsync()].sort().join());
    await writeFile(path.join(ownership, "holder.json"), "mine");
    await writeFile(path.join(ownership, probe, "deeds.txt"), "mine");

    Assert.areEqual(["ownership/holder.json", `ownership/${probe}`, "ownership/holder.json.bak", "ownership/holder.json.d"].sort().join(), [...await records.listUnrelatedAsync()].sort().join());
  }

  @TestMethod
  public async countsARecordItCannotOpenAsUnrelatedAndLeavesIt(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await OwnershipRecordFixture.writeAsync(folder.path, OwnershipRecorderTests.EARLIER);
    const records = new OwnershipRecordFile(folder.path);
    const entries: (readonly string[])[] = [];

    for (const isHeld of [true, false]) {
      using opening = isHeld ? new OpeningPatchFixture(records.file, () => Promise.reject(new Error("EBUSY: in use")), false) : null;
      entries.push(await records.listUnrelatedAsync());
      Assert.areEqual(isHeld, !Object.isNull(opening));
    }

    Assert.areEqual("ownership/holder.json|", entries.map(t => t.join()).join("|"));
    Assert.areEqual("earlier", (await records.readAsync())?.generation);
  }

  @TestMethod
  public async usesOnlyAFolderAndAFileWithTheRightsItGivesThem(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "data")));
    const { root } = lock.dataDirectory;
    await OwnershipRecordFixture.writeAsync(root, OwnershipRecorderTests.EARLIER);
    const { uid } = await stat(root);
    const keepsRights = process.platform !== "win32";

    Assert.areEqual(keepsRights, !Object.isNull(await new OwnershipRecordFile(root, uid, "linux").readTextAsync()));
    const held = await new OwnershipRecordFile(root, uid, "linux").takeAsync();
    await held?.closeAsync();
    Assert.areEqual(keepsRights, !Object.isNull(held));
  }

  @TestMethod
  public async readsNoRecordOfAnotherUserOrOneThatIsTooLargeOrNoRecord(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "data")));
    const { root } = lock.dataDirectory;
    await OwnershipRecordFixture.writeAsync(root, OwnershipRecorderTests.EARLIER);
    const file = path.join(root, "ownership", "holder.json");
    const records = new OwnershipRecordFile(root, OwnershipRecorderTests.USER);

    Assert.isNull(await new OwnershipRecordFile(root, OwnershipRecorderTests.USER + 1).readAsync());
    await writeFile(file, "{}");
    Assert.areEqual("{}", await records.readTextAsync());
    Assert.isNull(await records.readAsync());
    await writeFile(file, "x".repeat(70_000));
    Assert.isNull(await records.readTextAsync());
    Assert.isNull(await records.takeAsync());
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async readsNoRecordThroughALinkOrWithOtherRightsAndLeavesThem(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "data")));
    const { root } = lock.dataDirectory;
    await OwnershipRecordFixture.writeAsync(root, OwnershipRecorderTests.EARLIER);
    const ownership = path.join(root, "ownership");
    const file = path.join(ownership, "holder.json");
    const other = path.join(folder.path, "other");
    const records = new OwnershipRecordFile(root);
    const outcomes: string[] = [];
    const addAsync = async (name: string): Promise<void> => {
      outcomes.push([name, Object.isNull(await records.readTextAsync()), Object.isNull(await records.takeAsync())].join());
    };

    await chmod(file, 0o644);
    await addAsync("open file");
    await chmod(file, 0o600);
    await chmod(ownership, 0o755);
    await addAsync("open folder");
    await chmod(ownership, 0o700);
    await rename(ownership, other);
    await symlink(other, ownership);
    await addAsync("linked folder");
    Assert.areEqual("ownership", (await records.listUnrelatedAsync()).join());
    await rename(ownership, path.join(folder.path, "link"));
    await mkdir(ownership, { mode: 0o700 });
    await symlink(path.join(other, "holder.json"), file);
    await addAsync("linked file");
    await rename(file, path.join(folder.path, "file-link"));
    await link(path.join(other, "holder.json"), file);
    await addAsync("second name of a record");

    Assert.areEqual("open file,true,true|open folder,true,true|linked folder,true,true|linked file,true,true|second name of a record,true,true", outcomes.join("|"));
    Assert.areEqual("holder.json", (await readdir(other)).join());
  }

  private static taken(root: string): string {
    return `The runtime could not record that it holds the data directory: something else is in the place of its record, ${path.join(root, "ownership", "holder.json")}; the first start after that is moved away records it again`;
  }

  private static async recordAsync(recorder: OwnershipRecorder, presence: { readonly stampAsync: () => Promise<readonly UpdateProcess[]> }, isPrivate: boolean, line: string | null = null): Promise<OwnershipRecorder> {
    Assert.areEqual(line, await recorder.recordAsync(presence, isPrivate));
    return recorder;
  }

  private static async createAsync(lock: OwnershipLock, program: string | null = "/opt/app"): Promise<OwnershipRecorder> {
    return new OwnershipRecorder(lock, await OwnershipPlace.readAsync(lock.dataDirectory), "linux", OwnershipRecorderTests.USER, { readAsync: () => Promise.resolve(program) });
  }
}
