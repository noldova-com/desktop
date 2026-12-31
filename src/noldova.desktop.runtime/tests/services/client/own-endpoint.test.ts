/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { symlink, writeFile } from "node:fs/promises";
import path from "node:path";

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { EndpointRefusedException } from "@noldova/desktop.runtime";

import { OwnEndpoint } from "../../../src/services/client/own-endpoint.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";

@TestClass
export class OwnEndpointTests {
  @TestMethod
  @TestData("darwin")
  @TestData("linux")
  public async leadsToTheOwnFoldersSocketWhereverTheFileSaysItIs(platform: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const socket = path.join(folder.path, "runtime.sock");

    const missing = await OwnEndpoint.resolveAsync("/elsewhere/runtime.sock", socket, platform);
    await writeFile(socket, "");
    const there = await OwnEndpoint.resolveAsync("/elsewhere/runtime.sock", socket, platform);

    Assert.areEqual(socket, missing.path);
    Assert.areEqual(socket, there.path);
  }

  @TestMethod
  @TestData("tcp://127.0.0.1:4100")
  @TestData("tcp://127.0.0.1/runtime.sock")
  @TestData("/elsewhere/other.sock")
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
    await Assert.throwsAsync(() => OwnEndpoint.resolveAsync("/data/runtime\0.sock", path.join(path.resolve("data"), "runtime\0.sock"), "linux"), Error);
  }

  @TestMethod
  public async takesTheFilesAddressOnWindows(): Promise<void> {
    Assert.areEqual(4100, (await OwnEndpoint.resolveAsync("tcp://127.0.0.1:4100", "unused", "win32")).port);
  }
}
