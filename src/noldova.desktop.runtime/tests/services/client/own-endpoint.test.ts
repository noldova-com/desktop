/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, symlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { mock } from "node:test";

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { EndpointRefusedException } from "@noldova/desktop.runtime";

import { OwnEndpoint } from "../../../src/services/client/own-endpoint.js";
import { FilePlace } from "../../../src/services/files/file-place.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";

@TestClass
export class OwnEndpointTests {
  @TestMethod
  @TestData("darwin")
  @TestData("linux")
  public async leadsToTheOwnFoldersSocket(platform: string): Promise<void> {
    Assert.areEqual("/data/discovery/runtime.sock", (await OwnEndpoint.resolveAsync("/data/discovery/runtime.sock", "/data/discovery/runtime.sock", platform)).path);
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async takesAnotherSpellingOfItsOwnFolderAndNoOtherFolder(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const own = path.join(folder.path, "own");
    const other = path.join(folder.path, "other");
    const spelling = path.join(folder.path, "spelling");
    await mkdir(own);
    await mkdir(other);
    await symlink(own, spelling);
    const socket = path.join(own, "runtime.sock");
    await writeFile(socket, "");

    Assert.areEqual(socket, (await OwnEndpoint.resolveAsync(path.join(spelling, "runtime.sock"), socket, "linux")).path);
    Assert.areEqual(socket, (await OwnEndpoint.resolveAsync(`${folder.path}/other/../own/runtime.sock`, socket, "linux")).path);
    await Assert.throwsAsync(() => OwnEndpoint.resolveAsync(path.join(other, "runtime.sock"), socket, "linux"), EndpointRefusedException);
    await Assert.throwsAsync(() => OwnEndpoint.resolveAsync("/gone/runtime.sock", "/missing/runtime.sock", "linux"), EndpointRefusedException);
  }

  @TestMethod
  public async takesASocketWhosePublishedFolderIsItsOwnInAnotherSpelling(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const socket = path.join(folder.path, "runtime.sock");
    await writeFile(socket, "");
    const reading = mock.method(FilePlace, "readAsync", () => Promise.resolve("1:2"));
    try {
      Assert.areEqual(socket, (await OwnEndpoint.resolveAsync("/spelling/runtime.sock", socket, "linux")).path);
      Assert.areEqual(["/spelling", folder.path].join(), reading.mock.calls.map(t => t.arguments.join()).join());
    }
    finally {
      reading.mock.restore();
    }
  }

  @TestMethod
  @TestData("tcp://127.0.0.1:4100")
  @TestData("tcp://127.0.0.1/runtime.sock")
  @TestData("/elsewhere/other.sock")
  @TestData("/elsewhere/runtime.sock")
  @TestData("runtime.sock")
  @TestData("")
  public async refusesEveryOtherAddress(published: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();

    const exception = await Assert.throwsAsync(() => OwnEndpoint.resolveAsync(published, path.join(folder.path, "runtime.sock"), "linux"), EndpointRefusedException);

    Assert.areEqual(published, exception.endpoint);
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public async refusesALinkInTheSocketsPlace(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const socket = path.join(folder.path, "runtime.sock");
    await symlink(path.join(folder.path, "other.sock"), socket);

    await Assert.throwsAsync(() => OwnEndpoint.resolveAsync(socket, socket, "linux"), EndpointRefusedException);
  }

  @TestMethod
  public async passesOnWhyTheSocketCannotBeLookedAt(): Promise<void> {
    await Assert.throwsAsync(() => OwnEndpoint.resolveAsync("/data/runtime\0.sock", "/data/runtime\0.sock", "linux"), Error);
  }

  @TestMethod
  public async takesTheFilesAddressOnWindows(): Promise<void> {
    Assert.areEqual(4100, (await OwnEndpoint.resolveAsync("tcp://127.0.0.1:4100", "unused", "win32")).port);
  }
}
