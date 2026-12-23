/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, symlink, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { ProfileStamps } from "../../../src/services/environment/profile-stamps.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";

@TestClass
export class ProfileStampsTests {
  private static readonly PROFILES: readonly string[] = [".zshrc", ".profile"];

  @TestMethod
  public async stampsEachProfileOfTheHomeFolderAsItStands(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    using profiles = new ProfileStamps(folder.path, undefined, ProfileStampsTests.PROFILES);
    const profile = path.join(folder.path, ".profile");

    const missing = await profiles.readStampAsync();
    await writeFile(profile, "export EDITOR=vi\n");
    const written = await profiles.readStampAsync();
    const unchanged = await profiles.readStampAsync();
    await writeFile(profile, "export EDITOR=vim\n");
    const rewritten = await profiles.readStampAsync();

    Assert.areEqual(JSON.stringify([false, true, false]), JSON.stringify([missing === written, written === unchanged, written === rewritten]));
  }

  @TestMethod
  public async stampsTheProfilesOfTheFollowedZshFolderAndSaysWhetherItIsAnotherOne(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const zsh = path.join(folder.path, "zsh");
    await mkdir(zsh);
    using profiles = new ProfileStamps(folder.path, undefined, ProfileStampsTests.PROFILES);

    const unfollowed = await profiles.readStampAsync();
    const isOther = [await profiles.followAsync(zsh), await profiles.followAsync(zsh)];
    const followed = await profiles.readStampAsync();
    await writeFile(path.join(zsh, ".zshrc"), "export EDITOR=vim\n");
    const written = await profiles.readStampAsync();
    isOther.push(await profiles.followAsync(undefined));

    Assert.areEqual(JSON.stringify([true, false, true]), JSON.stringify(isOther));
    Assert.areEqual(JSON.stringify([false, false]), JSON.stringify([unfollowed === followed, followed === written]));
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async stampsTheTargetOfAProfileLinkSoAWriteThereOrANewTargetShows(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const link = path.join(folder.path, ".profile");
    const target = path.join(folder.path, "profile");
    const other = path.join(folder.path, "other");
    await writeFile(target, "export EDITOR=vi\n");
    await writeFile(other, "export EDITOR=vi\n");
    await symlink(target, link);
    using profiles = new ProfileStamps(folder.path, undefined, ProfileStampsTests.PROFILES);

    const linked = await profiles.readStampAsync();
    await writeFile(target, "export EDITOR=vim\n");
    const written = await profiles.readStampAsync();
    await unlink(link);
    await symlink(other, link);
    const repointed = await profiles.readStampAsync();

    Assert.areEqual(JSON.stringify([false, false]), JSON.stringify([linked === written, written === repointed]));
  }
}
