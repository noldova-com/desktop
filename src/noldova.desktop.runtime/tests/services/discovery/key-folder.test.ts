/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { chmod, mkdir, realpath, stat, symlink, writeFile } from "node:fs/promises";
import { userInfo } from "node:os";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { DataDirectory, KeyFolderNotPrivateException } from "@noldova/desktop.runtime";

import type { IFolderAccess } from "../../../src/interfaces/i-folder-access.js";
import { KeyFolder } from "../../../src/services/discovery/key-folder.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { FolderHandleFixture } from "../../fixtures/folder-handle.fixture.js";
import { OwnerlessVolumeFixture } from "../../fixtures/ownerless-volume.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";

@TestClass
export class KeyFolderTests {
  private static readonly ENTRY: string = "0: group:everyone inherited allow list";

  @TestMethod
  public async leavesAPrivateFolderAsItIs(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const handle = new FolderHandleFixture(0o700);
    const removed: string[] = [];

    await KeyFolderTests.create(folder.path, handle, removed).closeAsync(true);

    Assert.areEqual("close", handle.steps.join());
    Assert.areEqual(0, removed.length);
    Assert.isTrue(existsSync(new DataDirectory(folder.path).discoveryFolder));
  }

  @TestMethod
  @TestData(0o755)
  @TestData(0o777)
  @TestData(0o1700)
  public async makesAnOpenFolderPrivateAndChecksItAgain(mode: number): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const handle = new FolderHandleFixture(mode);
    const removed: string[] = [];

    await KeyFolderTests.create(folder.path, handle, removed).closeAsync(true);

    Assert.areEqual("700,close", handle.steps.join());
    Assert.areEqual(new DataDirectory(folder.path).discoveryFolder, removed.join());
  }

  @TestMethod
  public async removesTheEntriesThatGiveAnotherAccountAccess(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const removed: string[] = [];

    await KeyFolderTests.create(folder.path, new FolderHandleFixture(0o700), removed,
      { explainAsync: () => Promise.resolve(removed.length === 0 ? KeyFolderTests.ENTRY : null) }).closeAsync(true);

    Assert.areEqual(1, removed.length);
  }

  @TestMethod
  public async refusesAFolderThatStaysOpen(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const foreign = new FolderHandleFixture(0o700);
    foreign.user = 502;
    const cases = [
      KeyFolderTests.create(folder.path, new FolderHandleFixture(0o777, {}, () => 0o777)),
      KeyFolderTests.create(folder.path, foreign),
      KeyFolderTests.create(folder.path, new FolderHandleFixture(0o700), [], { explainAsync: () => Promise.resolve(KeyFolderTests.ENTRY) })
    ];

    const reasons: string[] = [];
    for (const refused of cases) {
      const exception = await Assert.throwsAsync(() => refused.closeAsync(true), KeyFolderNotPrivateException);
      Assert.areEqual(folder.path, exception.dataDirectory);
      reasons.push(exception.reason);
    }

    Assert.areEqual(["its rights stayed 777", "it belongs to another user", KeyFolderTests.ENTRY].join("|"), reasons.join("|"));
  }

  @TestMethod
  public async refusesWhenARepairOrACheckFails(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const failure = new Error("EIO: not read");
    const cases = [
      KeyFolderTests.create(folder.path, new FolderHandleFixture(0o755, { 1: "EPERM: 700" })),
      KeyFolderTests.create(folder.path, new FolderHandleFixture(0o700), [], { explainAsync: () => Promise.reject(failure) }),
      new KeyFolder(new DataDirectory(folder.path), KeyFolderTests.closed(), () => Promise.resolve(), FolderHandleFixture.USER, () => Promise.reject(failure))
    ];

    for (const refused of cases)
      await Assert.throwsAsync(() => refused.closeAsync(true), KeyFolderNotPrivateException);
    const last = await Assert.throwsAsync(() => KeyFolderTests.create(folder.path, new FolderHandleFixture(0o700), [], { explainAsync: () => Promise.reject(failure) }).closeAsync(false),
      KeyFolderNotPrivateException);

    Assert.areEqual("Error: EIO: not read", last.reason);
    Assert.areEqual(failure, last.cause);
  }

  @TestMethod
  @TestData("ENOSPC")
  @TestData("EDQUOT")
  public async leavesAFullDiskToWhoeverSaysSo(code: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const full = Object.assign(new Error(code), { code });
    const refused = new KeyFolder(new DataDirectory(folder.path), KeyFolderTests.closed(), () => Promise.resolve(), FolderHandleFixture.USER, () => Promise.reject(full));

    Assert.areEqual(full, await Assert.throwsAsync(() => refused.closeAsync(true), Error));
  }

  @TestMethod
  public async passesAMissingFolderOnlyWhenItIsNotToBeMade(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const missing = Object.assign(new Error("ENOENT"), { code: "ENOENT" });
    const create = (): KeyFolder => new KeyFolder(new DataDirectory(folder.path), KeyFolderTests.closed(), () => Promise.resolve(), FolderHandleFixture.USER, () => Promise.reject(missing));

    await create().closeAsync(false);
    const isMade = existsSync(new DataDirectory(folder.path).discoveryFolder);
    await Assert.throwsAsync(() => create().closeAsync(true), KeyFolderNotPrivateException);

    Assert.isFalse(isMade);
  }

  @TestMethod
  public async checksOnMacOSAndLinuxOnly(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const directory = new DataDirectory(folder.path);
    await writeFile(directory.discoveryFolder, "not a folder");

    await KeyFolder.requirePrivateAsync(directory, true, "win32");
    for (const platform of ["darwin", "linux"])
      await Assert.throwsAsync(() => KeyFolder.requirePrivateAsync(directory, true, platform), KeyFolderNotPrivateException);
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async makesARealFolderPrivateAndRefusesALink(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const open = new DataDirectory(path.join(folder.path, "open"));
    const linked = new DataDirectory(path.join(folder.path, "linked"));
    await mkdir(open.discoveryFolder, { recursive: true });
    await chmod(open.discoveryFolder, 0o777);
    await mkdir(linked.root);
    await symlink(open.discoveryFolder, linked.discoveryFolder);

    await KeyFolder.requirePrivateAsync(open, true);
    await Assert.throwsAsync(() => KeyFolder.requirePrivateAsync(linked, true), KeyFolderNotPrivateException);
    const foreign = await Assert.throwsAsync(() => new KeyFolder(open, KeyFolderTests.closed(), () => Promise.resolve(), userInfo().uid + 1).closeAsync(true), KeyFolderNotPrivateException);

    Assert.areEqual(0o700, (await stat(open.discoveryFolder)).mode & 0o7777);
    Assert.areEqual("it belongs to another user", foreign.reason);
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async removesARealInheritedEntryAndRefusesARealVolumeWithoutOwners(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    execFileSync("/bin/chmod", ["+a", "group:everyone allow list,search,file_inherit,directory_inherit", folder.path]);
    const directory = new DataDirectory(path.join(folder.path, "data"));
    await mkdir(directory.discoveryFolder, { recursive: true });
    const list = (): string => execFileSync("/bin/ls", ["-led", directory.discoveryFolder], { encoding: "utf8" });
    const before = list();
    await using volume = await OwnerlessVolumeFixture.createAsync();

    await KeyFolder.requirePrivateAsync(directory, true);
    const refused = await Assert.throwsAsync(() => KeyFolder.requirePrivateAsync(new DataDirectory(volume.mountPoint), true), KeyFolderNotPrivateException);

    Assert.isTrue(before.includes("group:everyone inherited allow"), before);
    Assert.isFalse(list().includes("everyone"), list());
    Assert.areEqual(0o700, (await stat(directory.discoveryFolder)).mode & 0o7777);
    Assert.areEqual(volume.mountPoint, refused.dataDirectory);
    Assert.isTrue(refused.reason.includes(await realpath(volume.mountPoint)), refused.reason);
  }

  private static closed(): IFolderAccess {
    return { explainAsync: () => Promise.resolve(null) };
  }

  private static create(root: string, handle: FolderHandleFixture, removed: string[] = [], access: IFolderAccess = KeyFolderTests.closed()): KeyFolder {
    return new KeyFolder(new DataDirectory(root), access, t => Promise.resolve(removed.push(t)), FolderHandleFixture.USER, t => handle.openAsync(t));
  }
}
