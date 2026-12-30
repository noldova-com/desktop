/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { chmod, link, mkdir, readdir, stat, symlink, writeFile } from "node:fs/promises";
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
  private static readonly USER: number = process.getuid?.() ?? 0;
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
    Assert.isFalse(existsSync(path.join(root, "ownership")));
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
      outcomes.push(`${String(line)} ${String(existsSync(path.join(lock.dataDirectory.root, "ownership")))}`);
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
      Assert.areEqual("EBUSY: in use", (await Assert.throwsAsync(() => recorder.forgetAsync(), Error)).message);
      modes.push(((await stat(root)).mode & 0o7777).toString(8));
    }
    finally {
      discarding.mock.restore();
    }

    if (process.platform !== "win32")
      Assert.areEqual("1700,1700", modes.join());
  }

  @TestMethod
  public async keepsNoRecordOnWindows(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "data")));
    const recorder = new OwnershipRecorder(lock, "win32", OwnershipRecorderTests.USER, { readAsync: () => Promise.resolve("/opt/app") });

    Assert.isNull(await recorder.recordAsync(OwnershipRecorderTests.PRESENCE, true));
    await recorder.forgetAsync();

    Assert.isFalse(existsSync(path.join(lock.dataDirectory.root, "ownership")));
  }

  @TestMethod
  public async readsNoRecordOfAnotherUserOrOneThatIsTooLargeOrNoFile(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using lock = OwnershipLock.acquire(new DataDirectory(path.join(folder.path, "data")));
    const { root } = lock.dataDirectory;
    await OwnershipRecorderTests.create(lock).recordAsync(OwnershipRecorderTests.PRESENCE, true);
    const file = path.join(root, "ownership", "holder.json");
    const records = new OwnershipRecordFile(root, OwnershipRecorderTests.USER);

    Assert.isNull(await new OwnershipRecordFile(root, OwnershipRecorderTests.USER + 1).readAsync());
    await writeFile(file, "x".repeat(70_000));
    Assert.isNull(await records.readTextAsync());
    await records.discardAsync();
    await mkdir(file, { recursive: true });
    Assert.isNull(await records.readTextAsync());
    await records.discardAsync();
    Assert.isNull(await records.readTextAsync());
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async readsNoRecordThroughALinkAndDiscardsOnlyTheLink(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const root = path.join(folder.path, "data");
    const other = path.join(folder.path, "other");
    await mkdir(path.join(root, "ownership"), { recursive: true });
    await mkdir(other);
    await writeFile(path.join(other, "holder.json"), "{}");
    const records = new OwnershipRecordFile(root);
    const texts: (string | null)[] = [];

    await symlink(path.join(other, "holder.json"), path.join(root, "ownership", "holder.json"));
    texts.push(await records.readTextAsync());
    await records.discardAsync();
    await mkdir(path.join(root, "ownership"));
    await link(path.join(other, "holder.json"), path.join(root, "ownership", "holder.json"));
    texts.push(await records.readTextAsync());
    await records.discardAsync();
    await symlink(other, path.join(root, "ownership"));
    texts.push(await records.readTextAsync());
    await records.discardAsync();

    Assert.areEqual("null,null,null", texts.map(String).join());
    Assert.areEqual("holder.json", (await readdir(other)).join());
  }

  private static create(lock: OwnershipLock): OwnershipRecorder {
    return new OwnershipRecorder(lock, "linux", OwnershipRecorderTests.USER, { readAsync: () => Promise.resolve("/opt/app") });
  }
}
