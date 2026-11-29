/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync, type PathLike, statSync } from "node:fs";
import { mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { FolderCreation } from "../../../src/services/files/folder-creation.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";

@TestClass
export class FolderCreationTests {
  @TestMethod
  public async createsAFolderAndTheMissingFoldersAboveItAndKeepsOneThatExists(): Promise<void> {
    await FolderCreationTests.withFolderAsync(async folder => {
      const nested = path.join(folder, "package", "app");

      const created = await FolderCreation.createAsync(nested);
      const kept = await FolderCreation.createAsync(nested);

      Assert.areEqual(path.toNamespacedPath(path.join(folder, "package")), path.toNamespacedPath(String(created)));
      Assert.isUndefined(kept);
      Assert.isTrue(existsSync(nested));
    });
  }

  @TestMethod
  public async keepsAFolderThatExistsWhenWindowsAnswersEpermForIt(): Promise<void> {
    await FolderCreationTests.withFolderAsync(async folder => {
      const created = await FolderCreation.createAsync(folder, 0o700, FolderCreationTests.deny("EPERM", folder));

      Assert.isUndefined(created);
    });
  }

  @TestMethod
  @TestData("missing")
  @TestData("file")
  public async passesOnEpermWhenNoFolderIsThere(name: string): Promise<void> {
    await FolderCreationTests.withFolderAsync(async folder => {
      const target = path.join(folder, name);
      await writeFile(path.join(folder, "file"), "");

      const error = await Assert.throwsAsync(() => FolderCreation.createAsync(target, 0o700, FolderCreationTests.deny("EPERM", target)), Error);

      Assert.areEqual(`EPERM: operation not permitted, mkdir '${target}'`, error.message);
    });
  }

  @TestMethod
  public async passesOnAnyOtherFailureEvenForAFolderThatExists(): Promise<void> {
    await FolderCreationTests.withFolderAsync(async folder => {
      const error = await Assert.throwsAsync(() => FolderCreation.createAsync(folder, 0o700, FolderCreationTests.deny("EACCES", folder)), Error);

      Assert.areEqual(`EACCES: operation not permitted, mkdir '${folder}'`, error.message);
    });
  }

  @TestMethod
  public async createsEveryFolderWithTheModeItIsGiven(): Promise<void> {
    await FolderCreationTests.withFolderAsync(async folder => {
      const asked: string[] = [];

      await FolderCreation.createAsync(path.join(folder, "signing"), 0o700, async (target, options) => {
        asked.push(`${String(target)} ${JSON.stringify(options)}`);
        await mkdir(target, options);
        return undefined;
      });

      Assert.areEqual(`${path.join(folder, "signing")} {"recursive":true,"mode":448}`, asked.join());
    });
  }

  @TestMethod
  public async makesANewFolderOfItsOwnUnderTheTemporaryFolderEachTime(): Promise<void> {
    const first = await FolderCreation.createTemporaryAsync("desktop-build-");
    const second = await FolderCreation.createTemporaryAsync("desktop-build-");
    try {
      Assert.areEqual(JSON.stringify([tmpdir(), tmpdir()]), JSON.stringify([path.dirname(first), path.dirname(second)]));
      Assert.isTrue(/^desktop-build-[A-Za-z0-9]{6}$/.test(path.basename(first)) && first !== second, `${first} ${second}`);
      Assert.isTrue(statSync(first).isDirectory() && statSync(second).isDirectory());
    }
    finally {
      await rm(first, { recursive: true, force: true });
      await rm(second, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async makesTheTemporaryFolderInTheParentItIsGivenAndOnlyThatFolder(): Promise<void> {
    await FolderCreationTests.withFolderAsync(async parent => {
      const asked: string[] = [];

      const folder = await FolderCreation.createTemporaryAsync("stage-", parent, async (target, options) => {
        asked.push(`${String(target)} ${JSON.stringify(options)}`);
        await mkdir(target, options);
        return undefined;
      });

      Assert.areEqual(`${folder} {"mode":448}`, asked.join());
      Assert.areEqual(parent, path.dirname(folder));
      Assert.isTrue(/^stage-[A-Za-z0-9]{6}$/.test(path.basename(folder)) && statSync(folder).isDirectory(), folder);
    });
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async makesTheTemporaryFolderForItsOwnerOnlyAsMkdtempDoes(): Promise<void> {
    await FolderCreationTests.withFolderAsync(async parent => {
      const folder = await FolderCreation.createTemporaryAsync("stage-", parent);

      Assert.areEqual((0o700).toString(8), (statSync(folder).mode & 0o777).toString(8));
    });
  }

  @TestMethod
  public async keepsTheTemporaryFolderItMadeWhenWindowsStillAnswersEperm(): Promise<void> {
    await FolderCreationTests.withFolderAsync(async parent => {
      let made = "";

      const folder = await FolderCreation.createTemporaryAsync("stage-", parent, async (target: PathLike) => {
        made = String(target);
        await mkdir(made);
        throw FolderCreationTests.fail("EPERM", made);
      });

      Assert.areEqual(made, folder);
      Assert.isTrue(statSync(folder).isDirectory());
    });
  }

  @TestMethod
  @TestData("EPERM", false)
  @TestData("EACCES", true)
  public async passesOnATemporaryFolderFailureUnlessEpermMeetsTheFolder(code: string, isMade: boolean): Promise<void> {
    await FolderCreationTests.withFolderAsync(async parent => {
      let target = "";

      const error = await Assert.throwsAsync(() => FolderCreation.createTemporaryAsync("stage-", parent, async (folder: PathLike) => {
        target = String(folder);
        if (isMade)
          await mkdir(target);
        throw FolderCreationTests.fail(code, target);
      }), Error);

      Assert.areEqual(`${code}: operation not permitted, mkdir '${target}'`, error.message);
    });
  }

  private static deny(code: string, folder: string): () => Promise<never> {
    return async () => {
      throw FolderCreationTests.fail(code, folder);
    };
  }

  private static fail(code: string, folder: string): Error {
    return Object.assign(new Error(`${code}: operation not permitted, mkdir '${folder}'`), { code });
  }

  private static async withFolderAsync(run: (folder: string) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-folder-creation-");
    try {
      await run(folder);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
