/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type PathLike, statSync } from "node:fs";
import { mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { PlatformFixture } from "./platform.fixture.js";
import { TemporaryFolderFixture } from "./temporary-folder.fixture.js";

@TestClass
export class TemporaryFolderFixtureTests {
  @TestMethod
  public async makesAFolderOfItsOwnUnderTheTemporaryFolderEachTime(): Promise<void> {
    const first = await TemporaryFolderFixture.createAsync("tf-");
    const second = await TemporaryFolderFixture.createAsync("tf-");
    try {
      Assert.areEqual(JSON.stringify([tmpdir(), tmpdir()]), JSON.stringify([path.dirname(first), path.dirname(second)]));
      Assert.isTrue(path.basename(first).startsWith("tf-") && first !== second, `${first} ${second}`);
      Assert.isTrue(statSync(first).isDirectory() && statSync(second).isDirectory());
    }
    finally {
      await rm(first, { recursive: true, force: true });
      await rm(second, { recursive: true, force: true });
    }
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async makesTheFolderForItsOwnerOnlyAsMkdtempDoes(): Promise<void> {
    const folder = await TemporaryFolderFixture.createAsync("tf-");
    try {
      Assert.areEqual((0o700).toString(8), (statSync(folder).mode & 0o777).toString(8));
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async keepsTheFolderItMadeWhenWindowsStillAnswersEperm(): Promise<void> {
    let made = "";
    const folder = await TemporaryFolderFixture.createAsync("tf-", async (target: PathLike) => {
      made = String(target);
      await mkdir(made);
      throw Object.assign(new Error(`EPERM: operation not permitted, mkdir '${made}'`), { code: "EPERM" });
    });
    try {
      Assert.areEqual(made, folder);
      Assert.isTrue(statSync(folder).isDirectory());
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async passesOnEpermForAFolderWindowsDidNotMake(): Promise<void> {
    let target = "";
    const error = await Assert.throwsAsync(() => TemporaryFolderFixture.createAsync("tf-", async (folder: PathLike) => {
      target = String(folder);
      throw Object.assign(new Error(`EPERM: operation not permitted, mkdir '${target}'`), { code: "EPERM" });
    }), Error);

    Assert.areEqual(`EPERM: operation not permitted, mkdir '${target}'`, error.message);
  }
}
