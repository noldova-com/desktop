/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { TemporaryFolderFixture } from "@noldova/desktop.runtime/testing";

import type { ScrollPhase } from "../../src/enums/scroll-phase.js";
import { MacScrollPhases } from "../../src/services/mac-scroll-phases.js";
import { PlatformFixture } from "../fixtures/platform.fixture.js";
import { ScrollEventsShimFixture } from "../fixtures/scroll-events-shim.fixture.js";

@TestClass
export class MacScrollPhasesTests {
  private readonly heard: ScrollPhase[] = [];
  private readonly logs: string[] = [];

  @TestMethod
  public async tellsWhenFingersTouchAndLeaveAndWhenTheScrollAfterwardsIsOver(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = await MacScrollPhasesTests.writeAsync(folder, "{ watchScrolls(listener) { [1, 8, 256, 1024, 2048, 1, 16, 4096].forEach(listener); }, closeWatch() {} }");

    using phases = this.open("darwin", file);

    Assert.isNotNull(phases);
    Assert.areEqual("Begin,Lift,Coast,End,Begin,Cancel,End", this.heard.join(","));
    Assert.areEqual("", this.logs.join("|"));
  }

  @TestMethod
  public async hearsNothingAndClosesOnceAfterItsEnd(): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();
    const file = await MacScrollPhasesTests.writeAsync(folder,
      "{ watchScrolls(listener) { this.listener = listener; }, closeWatch() { this.listener(1); if (this.isClosed) throw new Error('closed twice'); this.isClosed = true; } }");
    const phases = this.open("darwin", file);

    phases?.[Symbol.dispose]();
    phases?.[Symbol.dispose]();

    Assert.isNotNull(phases);
    Assert.areEqual("", this.heard.join(","));
  }

  @TestMethod
  @TestData("{ watchScrolls() { throw new Error('refused'); }, closeWatch() {} }")
  @TestData("{ watchScrolls() {} }")
  public async goesOnWithoutThemWhenTheAddonFails(exports: string): Promise<void> {
    await using folder = await TemporaryFolderFixture.createAsync();

    const phases = this.open("darwin", await MacScrollPhasesTests.writeAsync(folder, exports));

    Assert.isNull(phases);
    Assert.areEqual(1, this.logs.length);
    Assert.isTrue(this.logs.join("|").startsWith("The app doesn't hear when fingers leave the trackpad, so a swipe waits for its scroll to end: "), this.logs.join("|"));
  }

  @TestMethod
  public goesOnWithoutThemWhenTheAddonIsMissing(): void {
    Assert.isNull(this.open("darwin", MacScrollPhases.locate("riscv64")));
    Assert.areEqual(1, this.logs.length);
  }

  @TestMethod
  @TestData("linux")
  @TestData("win32")
  public triesNothingOutsideMacOs(platform: string): void {
    Assert.isNull(this.open(platform, "no-such-file.node"));
    Assert.areEqual(0, this.logs.length);
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public loadsThePackagesOwnAddonWhichRefusesAProcessWithoutAppKit(): void {
    Assert.isNull(this.open("darwin"));
    Assert.isTrue(this.logs.join("|").endsWith("Error: The scroll phase addon hears one listener, on the main thread of a process with AppKit."), this.logs.join("|"));
  }

  @TestMethod
  @PlatformFixture.macOnly()
  public async asksForScrollEventsAlonePassesEachOnAndStopsOnceWithTheClose(): Promise<void> {
    const lines = await ScrollEventsShimFixture.playAsync(MacScrollPhases.locate(process.arch));

    Assert.areEqual([
      "mask 4194304, added 1, removed 0", "passed on true", "heard 1 8 16 256 2048 4096",
      "mask 4194304, added 1, removed 1", "passed on true", "heard"
    ].join("|"), lines.join("|"));
  }

  private open(platform: string, file?: string): MacScrollPhases | null {
    return MacScrollPhases.open(platform, t => this.heard.push(t), t => this.logs.push(t), file);
  }

  private static async writeAsync(folder: TemporaryFolderFixture, exports: string): Promise<string> {
    const file = path.join(folder.path, "darwin-x64", "fake-addon.cjs");
    await mkdir(path.dirname(file));
    await writeFile(file, `module.exports = ${exports};`);
    return file;
  }
}
