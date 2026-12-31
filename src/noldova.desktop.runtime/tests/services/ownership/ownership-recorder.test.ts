/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { chmod, link, mkdir, readdir, rename, stat, symlink, writeFile } from "node:fs/promises";
import { userInfo } from "node:os";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { UpdateProcess } from "@noldova/desktop.protocol";
import { DataDirectory } from "@noldova/desktop.runtime";

import { FilePlace } from "../../../src/services/files/file-place.js";
import { OwnershipRecordFile } from "../../../src/services/ownership/ownership-record-file.js";
import { OwnershipLock } from "../../../src/services/ownership/ownership-lock.js";
import { OwnershipRecorder } from "../../../src/services/ownership/ownership-recorder.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";

@TestClass
export class OwnershipRecorderTests {
  private static readonly USER: number = userInfo().uid;
  private static readonly STAMP: UpdateProcess = new UpdateProcess(process.pid, 1_000, 1_010, "runtime");
  private static readonly PRESENCE: { readonly stampAsync: () => Promise<readonly UpdateProcess[]> } = { stampAsync: () => Promise.resolve([OwnershipRecorderTests.STAMP]) };

  @TestMethod
  public async recordsWhoHoldsTheDirectoryUntilItIsForgotten(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "data")));
    const { root, ownershipDatabase } = lock.dataDirectory;
    const records = new OwnershipRecordFile(root, OwnershipRecorderTests.USER);
    const recorder = OwnershipRecorderTests.create(lock);

    Assert.isNull(await recorder.recordAsync(OwnershipRecorderTests.PRESENCE, true));
    const first = await records.readAsync();
    Assert.isNull(await recorder.recordAsync(OwnershipRecorderTests.PRESENCE, true));
    const second = await records.readAsync();
    await recorder.forgetAsync();

    Assert.areEqual(JSON.stringify(OwnershipRecorderTests.STAMP.toJson()), JSON.stringify(first?.process.toJson()));
    Assert.areEqual([OwnershipRecorderTests.USER, "/opt/app", await FilePlace.readAsync(root), await FilePlace.readAsync(ownershipDatabase)].join("|"),
      [first?.user, first?.program, first?.folder, first?.lock].join("|"));
    Assert.areNotEqual(first?.generation, second?.generation);
    Assert.isNull(await records.readAsync());
    Assert.areEqual(0, (await readdir(path.join(root, "ownership"))).length);
  }

  @TestMethod
  public async removesAnEarlierRecordWithoutANewOneWhenTheFolderIsNotPrivateOrTheProcessIsUnknown(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "data")));
    const recorder = OwnershipRecorderTests.create(lock);
    const attempts: readonly (() => Promise<string | null>)[] = [
      () => recorder.recordAsync(OwnershipRecorderTests.PRESENCE, false),
      () => recorder.recordAsync({ stampAsync: () => Promise.resolve([]) }, true),
      () => new OwnershipRecorder(lock, "linux", OwnershipRecorderTests.USER, { readAsync: () => Promise.resolve(null) }).recordAsync(OwnershipRecorderTests.PRESENCE, true)
    ];
    const outcomes: string[] = [];

    for (const attemptAsync of attempts) {
      await recorder.recordAsync(OwnershipRecorderTests.PRESENCE, true);
      const line = await attemptAsync();
      outcomes.push(`${String(line)} ${String(existsSync(path.join(lock.dataDirectory.root, "ownership", "holder.json")))}`);
    }

    Assert.areEqual("null false,null false,null false", outcomes.join());
  }

  @TestMethod
  public async marksTheFolderWhenARecordCannotBeWrittenOrRemovedSoAnEarlierOneIsNeverUsed(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "data")));
    const { root } = lock.dataDirectory;
    const recorder = OwnershipRecorderTests.create(lock);
    await recorder.recordAsync(OwnershipRecorderTests.PRESENCE, true);
    await chmod(root, 0o700);
    const modes: string[] = [];
    const discarding = mock.method(OwnershipRecordFile.prototype, "discardAsync", () => Promise.reject(new Error("EBUSY: in use")));
    try {
      Assert.areEqual("The runtime could not record that it holds the data directory: Error: EBUSY: in use", await recorder.recordAsync(OwnershipRecorderTests.PRESENCE, true));
      modes.push(((await stat(root)).mode & 0o7777).toString(8));
      await chmod(root, 0o700);
      await recorder.forgetAsync();
      modes.push(((await stat(root)).mode & 0o7777).toString(8));
      const gone = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "gone")));
      gone.release();
      await rename(gone.dataDirectory.root, path.join(folder.path, "moved"));
      Assert.isTrue((await Assert.throwsAsync(() => OwnershipRecorderTests.create(gone).forgetAsync(), Error)).message.startsWith("ENOENT"));
    }
    finally {
      discarding.mock.restore();
    }

    if (process.platform !== "win32")
      Assert.areEqual("1700,1700", modes.join());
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
      const recorder = OwnershipRecorderTests.create(lock);
      const line = await recorder.recordAsync(OwnershipRecorderTests.PRESENCE, true);
      const record = await new OwnershipRecordFile(root, OwnershipRecorderTests.USER).readAsync();
      await recorder.forgetAsync();
      outcomes.push([name, existsSync(path.join(root, kept)), !Object.isNull(record), line].join("|"));
    }

    const taken = "The runtime could not record that it holds the data directory: something else is in the place of its record";
    Assert.areEqual(cases.map(([name, , isRecorded]) => [name, true, isRecorded, isRecorded ? null : taken].join("|")).join("\n"), outcomes.join("\n"));
  }

  @TestMethod
  public async removesTheTemporaryFilesAnInterruptedWriteLeftAndNothingElse(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const ownership = path.join(folder.path, "ownership");
    const temporary = "holder.json.0f8b2c1e-6a4d-4e2b-9c3f-1a2b3c4d5e6f.tmp";
    const records = new OwnershipRecordFile(folder.path);
    Assert.isTrue(await records.discardAsync());
    Assert.areEqual(0, (await records.listUnrelatedAsync()).length);
    await mkdir(ownership, { mode: 0o700 });
    for (const name of [temporary, "holder.json.tmp", "holder.json.bak"])
      await writeFile(path.join(ownership, name), "{");

    Assert.isTrue(await records.discardAsync());

    Assert.areEqual("holder.json.bak,holder.json.tmp", (await readdir(ownership)).sort().join());
    Assert.areEqual("ownership/holder.json.bak,ownership/holder.json.tmp", [...await records.listUnrelatedAsync()].sort().join());
  }

  @TestMethod
  public async usesOnlyAFolderAndAFileWithTheRightsItGivesThem(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "data")));
    const { root } = lock.dataDirectory;
    await OwnershipRecorderTests.create(lock).recordAsync(OwnershipRecorderTests.PRESENCE, true);
    const { uid } = await stat(root);
    const keepsRights = process.platform !== "win32";

    Assert.areEqual(keepsRights, !Object.isNull(await new OwnershipRecordFile(root, uid, "linux").readTextAsync()));
    Assert.areEqual(keepsRights, await new OwnershipRecordFile(root, uid, "linux").discardAsync());
  }

  @TestMethod
  public async readsNoRecordOfAnotherUserOrOneThatIsTooLargeOrNoRecord(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "data")));
    const { root } = lock.dataDirectory;
    await OwnershipRecorderTests.create(lock).recordAsync(OwnershipRecorderTests.PRESENCE, true);
    const file = path.join(root, "ownership", "holder.json");
    const records = new OwnershipRecordFile(root, OwnershipRecorderTests.USER);

    Assert.isNull(await new OwnershipRecordFile(root, OwnershipRecorderTests.USER + 1).readAsync());
    await writeFile(file, "{}");
    Assert.areEqual("{}", await records.readTextAsync());
    Assert.isNull(await records.readAsync());
    await writeFile(file, "x".repeat(70_000));
    Assert.isNull(await records.readTextAsync());
    Assert.isFalse(await records.discardAsync());
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async readsNoRecordThroughALinkOrWithOtherRightsAndLeavesThem(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "data")));
    const { root } = lock.dataDirectory;
    const recorder = OwnershipRecorderTests.create(lock);
    await recorder.recordAsync(OwnershipRecorderTests.PRESENCE, true);
    const ownership = path.join(root, "ownership");
    const file = path.join(ownership, "holder.json");
    const other = path.join(folder.path, "other");
    const records = new OwnershipRecordFile(root);
    const outcomes: string[] = [];
    const addAsync = async (name: string): Promise<void> => {
      outcomes.push([name, Object.isNull(await records.readTextAsync()), await records.discardAsync()].join());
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

    Assert.areEqual("open file,true,false|open folder,true,false|linked folder,true,false|linked file,true,false|second name of a record,true,true", outcomes.join("|"));
    Assert.areEqual("holder.json", (await readdir(other)).join());
  }

  private static create(lock: OwnershipLock): OwnershipRecorder {
    return new OwnershipRecorder(lock, "linux", OwnershipRecorderTests.USER, { readAsync: () => Promise.resolve("/opt/app") });
  }
}
