/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { AddonIncompleteException, AddonUnexpectedValueException, WindowsElevation } from "@noldova/desktop.runtime";

import { AddonModuleFixture } from "../../fixtures/addon-module.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";

@TestClass
export class WindowsElevationTests {
  @TestMethod
  @TestData("true", true)
  @TestData("false", false)
  public async answersWhatTheAddonReadsFromTheToken(answer: string, isElevated: boolean): Promise<void> {
    await using fake = await AddonModuleFixture.createAsync(`{ isElevated: () => ${answer} }`);

    Assert.areEqual(isElevated, new WindowsElevation(fake.file).isElevated());
  }

  @TestMethod
  @TestData("{ isElevated: () => 1 }")
  @TestData("{ isElevated: () => null }")
  public async refusesAnAnswerThatIsNotABoolean(exports: string): Promise<void> {
    await using fake = await AddonModuleFixture.createAsync(exports);

    Assert.throws(() => new WindowsElevation(fake.file).isElevated(), AddonUnexpectedValueException);
  }

  @TestMethod
  public async refusesAnAddonWithoutTheFunction(): Promise<void> {
    await using fake = await AddonModuleFixture.createAsync("{ isSameUser: () => true }");

    Assert.throws(() => new WindowsElevation(fake.file).isElevated(), AddonIncompleteException);
  }

  @TestMethod
  public async passesOnWhatWindowsRefuses(): Promise<void> {
    await using fake = await AddonModuleFixture.createAsync("{ isElevated: () => { throw new Error(\"OpenProcessToken failed with Windows error 5.\"); } }");

    const failure = Assert.throws(() => new WindowsElevation(fake.file).isElevated(), Error);

    Assert.areEqual("OpenProcessToken failed with Windows error 5.", failure.message);
  }

  @TestMethod
  public createsNoReaderOffWindows(): void {
    Assert.isNull(WindowsElevation.create("darwin"));
    Assert.isNull(WindowsElevation.create("linux"));
    Assert.isTrue(WindowsElevation.create("win32") instanceof WindowsElevation);
  }

  @TestMethod
  @PlatformFixture.windowsOnly()
  public readsThisProcesssOwnTokenThroughTheRealAddon(): void {
    Assert.isTrue(Object.isBoolean(WindowsElevation.create()?.isElevated()));
  }
}
