/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import type { IWindowsPeerAddon } from "../../../src/interfaces/i-windows-peer-addon.js";
import { NativeAddon } from "../../../src/services/native/native-addon.js";
import { ProcessHold } from "../../../src/services/process/process-hold.js";
import { ProcessOwnerReader } from "../../../src/services/process/process-owner.reader.js";
import { TemporaryFolderFixture } from "../../../src/testing/models/temporary-folder-fixture.js";
import { AddonModuleFixture } from "../../fixtures/addon-module.fixture.js";
import { SystemCommandFixture } from "../../fixtures/system-command.fixture.js";

@TestClass
export class ProcessOwnerReaderTests {
  @TestMethod
  public async knowsItsOwnProcess(): Promise<void> {
    Assert.isTrue(await ProcessOwnerReader.create(process.platform).isOwnAsync(process.pid));
  }

  @TestMethod
  public async readsALinuxProcesssOwnerFromItsFolderAndAMacProcesssFromThePs(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    await using fake = await AddonModuleFixture.createAsync("{}");
    await mkdir(path.join(folder.path, "4100"));
    const command = new SystemCommandFixture(["  99999\n"]);
    const isPosix = process.platform !== "win32";

    Assert.areEqual(isPosix, await ProcessOwnerReaderTests.create("linux", command, fake, folder.path).isOwnAsync(4100));
    Assert.isFalse(await ProcessOwnerReaderTests.create("darwin", command, fake, folder.path).isOwnAsync(4100));

    Assert.areEqual("/bin/ps -o uid= -p 4100", command.calls.map(t => t.join(" ")).join(";"));
  }

  @TestMethod
  @TestData("7n", "true", true, "7")
  @TestData("7n", "false", false, "7")
  @TestData("5", "true", false, "")
  public async asksWindowsAboutTheProcessItOpenedAndClosesIt(handle: string, isSame: string, isOwn: boolean, closed: string): Promise<void> {
    await using fake = await AddonModuleFixture.createAsync(`{ closed: [], openProcess: () => ${handle}, isSameUser: () => ${isSame}, closeHandle(t) { this.closed.push(t); } }`);
    const addon = new NativeAddon<IWindowsPeerAddon>(fake.file, ["openProcess", "isSameUser", "closeHandle"]);

    Assert.areEqual(isOwn, await new ProcessOwnerReader("win32", new SystemCommandFixture([]), addon).isOwnAsync(4100));

    Assert.areEqual(closed, String(Reflect.get(addon.load(), "closed")));
  }

  @TestMethod
  public keepsAWindowsProcessOpenWhileItIsHeld(): void {
    const steps: string[] = [];
    const windows = { openProcess: (processId: number) => { steps.push(`open ${processId}`); return processId === 4100 ? 9n : 87; }, closeHandle: (handle: bigint) => { steps.push(`close ${handle}`); } };

    Assert.isNull(ProcessHold.open("win32", 4200, windows));
    {
      using hold = ProcessHold.open("win32", 4100, windows);
      Assert.isNotNull(hold);
      steps.push("held");
    }
    {
      using hold = ProcessHold.open("linux", 4100, windows);
      Assert.isNotNull(hold);
    }

    Assert.areEqual("open 4200,open 4100,held,close 9", steps.join());
  }

  private static create(platform: string, command: SystemCommandFixture, fake: AddonModuleFixture, folder: string): ProcessOwnerReader {
    return new ProcessOwnerReader(platform, command, new NativeAddon<IWindowsPeerAddon>(fake.file, []), folder);
  }
}
