/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFileSync } from "node:child_process";
import { chmod, mkdir } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import type { IPosixProcessAddon } from "../../../src/interfaces/i-posix-process-addon.js";
import { FolderAccessFactory } from "../../../src/services/discovery/folder-access-factory.js";
import { MacFolderAccess } from "../../../src/services/discovery/mac-folder-access.js";
import { NativeAddon } from "../../../src/services/native/native-addon.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { AddonModuleFixture } from "../../fixtures/addon-module.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { SystemCommandFixture } from "../../fixtures/system-command.fixture.js";

@TestClass
export class MacFolderAccessTests {
  private static readonly REST: string = " 2 person  staff  64 Oct 16 12:00 /Users/person/data";

  @TestMethod
  @TestData("drwx------", null)
  @TestData("drwx-----T", null)
  @TestData("drwxr-xr-x@", null)
  @TestData("drwx-----T+", "0: group:everyone allow list")
  @TestData("ls: no such folder", "ls: no such folder")
  public async namesTheEntriesThatLetOthersInWhateverTheMode(mode: string, entry: string | null): Promise<void> {
    await using fake = await AddonModuleFixture.createAsync("{ readVolume: () => ['/System/Volumes/Data', false] }");
    const listing = `${mode}${MacFolderAccessTests.REST}\n${mode.endsWith("+") ? ` ${entry ?? String.empty}\n` : String.empty}`;

    const access = await MacFolderAccessTests.create(fake, listing).explainAsync("/Users/person/data");

    Assert.areEqual(Object.isNull(entry) ? null : listing.trim(), access);
  }

  @TestMethod
  public async namesAVolumeThatIgnoresOwnershipWithoutListingTheFolder(): Promise<void> {
    await using fake = await AddonModuleFixture.createAsync("{ readVolume: () => ['/Volumes/Shared', true] }");

    Assert.areEqual("the volume /Volumes/Shared is mounted with ownership ignored, so every account acts as the owner of its files",
      await MacFolderAccessTests.create(fake, String.empty).explainAsync("/Volumes/Shared/data"));
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async readsRealFolders(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const marked = path.join(folder.path, "marked");
    const shared = path.join(folder.path, "shared");
    await mkdir(marked);
    await chmod(marked, 0o1700);
    await mkdir(shared);
    execFileSync("/bin/chmod", ["+a", "group:everyone allow list", shared]);
    const access = FolderAccessFactory.create("darwin");

    Assert.isNull(await access.explainAsync(marked));
    Assert.isTrue((await access.explainAsync(shared))?.includes("group:everyone allow list") === true);
  }

  @TestMethod
  public async findsNoEntriesOnLinux(): Promise<void> {
    Assert.isNull(await FolderAccessFactory.create("linux").explainAsync("/home/person/data"));
  }

  private static create(fake: AddonModuleFixture, listing: string): MacFolderAccess {
    return new MacFolderAccess(new SystemCommandFixture([listing]), new NativeAddon<IPosixProcessAddon>(fake.file, ["readVolume"]), "person");
  }
}
