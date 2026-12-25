/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { once } from "node:events";
import { createServer } from "node:net";
import { join, parse } from "node:path";
import { randomUUID } from "node:crypto";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { FolderCreation } from "@noldova/desktop.runtime";
import { ProfileFolderHost, ProfileHolder } from "@noldova/desktop.electron";

import { FakeProfileLockFiles } from "../fixtures/fake-profile-lock-files.fixture.js";

@TestClass
export class ProfileFolderHostTests {
  @TestMethod
  @TestData("darwin")
  @TestData("linux")
  @TestData("win32")
  public async findsNoHolderInAProfileWithoutALock(platform: string): Promise<void> {
    await ProfileFolderHostTests.withFolderAsync(async folder => {
      Assert.areEqual(ProfileHolder.None, await new ProfileFolderHost(platform).findHolderAsync(folder));
      Assert.areEqual(ProfileHolder.None, await new ProfileFolderHost(platform).findHolderAsync(join(folder, "missing")));
    });
  }

  @TestMethod
  public async findsAnotherInstanceWhileItAnswersOnTheLocksSocketAndNoneOnceItHasEnded(): Promise<void> {
    await ProfileFolderHostTests.withFolderAsync(async folder => {
      const address = process.platform === "win32" ? `\\\\.\\pipe\\${randomUUID()}` : join(folder, "s");
      const locks = new FakeProfileLockFiles(address);
      const profiles = new ProfileFolderHost("linux", locks);
      const server = createServer(t => t.on("error", () => undefined));
      server.listen(address);
      await once(server, "listening");

      const answering = await profiles.findHolderAsync(folder);
      server.close();
      await once(server, "close");

      Assert.areEqual(ProfileHolder.OtherInstance, answering);
      Assert.areEqual(ProfileHolder.None, await profiles.findHolderAsync(folder));
      Assert.areEqual(join(folder, "SingletonSocket"), locks.opened[0]);
    });
  }

  @TestMethod
  @TestData("EBUSY", ProfileHolder.OtherInstance)
  @TestData("ENOENT", ProfileHolder.None)
  @TestData("EPERM", ProfileHolder.Unknown)
  public async tellsFromTheWindowsLocksFileWhoHoldsIt(code: string, holder: ProfileHolder): Promise<void> {
    const locks = new FakeProfileLockFiles(Object.assign(new Error(code), { code }));

    Assert.areEqual(holder, await new ProfileFolderHost("win32", locks).findHolderAsync("profile"));
    Assert.areEqual(`r+ ${join("profile", "lockfile")}`, locks.opened.join());
  }

  @TestMethod
  public async findsNoHolderForAWindowsLocksFileThatOpensAndClosesIt(): Promise<void> {
    const locks = new FakeProfileLockFiles(String.empty);

    Assert.areEqual(ProfileHolder.None, await new ProfileFolderHost("win32", locks).findHolderAsync("profile"));
    Assert.areEqual(1, locks.closed);
  }

  @TestMethod
  public async cannotTellTheHolderWhenTheLinkToTheSocketCannotBeRead(): Promise<void> {
    const locks = new FakeProfileLockFiles(Object.assign(new Error("EACCES"), { code: "EACCES" }));

    Assert.areEqual(ProfileHolder.Unknown, await new ProfileFolderHost("darwin", locks).findHolderAsync("profile"));
  }

  @TestMethod
  public async writesInAProfileItCreatesAndLeavesNothingInIt(): Promise<void> {
    await ProfileFolderHostTests.withFolderAsync(async folder => {
      const profile = join(folder, "data", "main");

      const profiles = new ProfileFolderHost(process.platform);
      await profiles.createAsync(profile);
      await profiles.tryWritingAsync(profile);

      Assert.areEqual(0, (await readdir(profile)).length);
    });
  }

  @TestMethod
  public async rejectsWithTheSystemsErrorAWriteInAMissingFolderWithoutCreatingIt(): Promise<void> {
    await ProfileFolderHostTests.withFolderAsync(async folder => {
      const failure = await new ProfileFolderHost(process.platform).tryWritingAsync(join(folder, "missing")).then(() => null, (error: unknown) => error);

      Assert.isTrue(failure instanceof Error && "code" in failure && failure.code === "ENOENT", String(failure));
      Assert.areEqual(0, (await readdir(folder)).length);
    });
  }

  @TestMethod
  public async rejectsWithTheSystemsErrorWhenTheProfileCannotBeCreated(): Promise<void> {
    await ProfileFolderHostTests.withFolderAsync(async folder => {
      const file = join(folder, "file");
      await writeFile(file, String.empty);

      const failure = await new ProfileFolderHost(process.platform).createAsync(file).then(() => null, (error: unknown) => error);

      Assert.isTrue(failure instanceof Error && "code" in failure && failure.code === "EEXIST", String(failure));
      Assert.areEqual("file", (await readdir(folder)).join());
    });
  }

  @TestMethod
  public async readsTheDrivesRoomForAProfileThatIsMissing(): Promise<void> {
    await ProfileFolderHostTests.withFolderAsync(async folder => {
      const profiles = new ProfileFolderHost(process.platform);

      Assert.isTrue(await profiles.readFreeBytesAsync(join(folder, "data", "main")) > 0);
      Assert.isTrue(await profiles.readFreeBytesAsync(join(parse(folder).root, randomUUID(), "main")) > 0);
    });
  }

  @TestMethod
  public async removesAFolderWithAllItHoldsAndIgnoresAMissingOne(): Promise<void> {
    await ProfileFolderHostTests.withFolderAsync(async folder => {
      const profiles = new ProfileFolderHost(process.platform);
      await mkdir(join(folder, "stand-in", "Cache"), { recursive: true });

      await profiles.removeAsync(join(folder, "stand-in"));
      await profiles.removeAsync(join(folder, "stand-in"));

      Assert.areEqual(0, (await readdir(folder)).length);
    });
  }

  private static async withFolderAsync(run: (folder: string) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("profile-");
    try {
      await run(folder);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
