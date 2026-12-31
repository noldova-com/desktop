/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";
import { TemporaryFolderFixture } from "@noldova/desktop.runtime/testing";

import { MacNotificationStatus } from "../../src/services/mac-notification-status.js";
import { NotificationStatusShimFixture } from "../fixtures/notification-status-shim.fixture.js";
import { PlatformFixture } from "../fixtures/platform.fixture.js";

@TestClass
export class MacNotificationStatusTests {
  @TestMethod
  public async passesOnWhatTheAddonAnswersEachTime(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = path.join(folder.path, "darwin-x64", "fake-addon.cjs");
    await mkdir(path.dirname(file));
    await writeFile(file, "let reads = 0; module.exports = { readStatus(listener) { setImmediate(listener, ++reads); } };");
    const status = new MacNotificationStatus(file);

    Assert.areEqual("1 2", [await status.readAsync(), await status.readAsync()].join(" "));
  }

  @TestMethod
  public async failsWhenTheAddonIsMissing(): Promise<void> {
    await Assert.throwsAsync(() => new MacNotificationStatus(MacNotificationStatus.locate("riscv64")).readAsync(), Error);
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async refusesAProcessThatIsNoAppInsteadOfEndingIt(): Promise<void> {
    const error = await Assert.throwsAsync(() => new MacNotificationStatus().readAsync(), Error);

    Assert.areEqual("The notification status addon needs an app that can notify.", error.message);
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async givesEachReadingItsOwnAnswerFromAnotherThreadAndLetsAProcessEndWithOneStillOpen(): Promise<void> {
    const lines = await NotificationStatusShimFixture.playAsync(MacNotificationStatus.locate(process.arch));

    Assert.areEqual([
      "The notification status addon needs an app that can notify.", "The notification status addon needs a listener.", "held 0", "first 1", "second 2"
    ].join("|"), lines.join("|"));
  }
}
