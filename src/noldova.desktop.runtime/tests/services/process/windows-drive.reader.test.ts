/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { AddonUnexpectedValueException, WindowsDriveReader } from "@noldova/desktop.runtime";

import { AddonModuleFixture } from "../../fixtures/addon-module.fixture.js";
import { PlatformFixture } from "../../fixtures/platform.fixture.js";

@TestClass
export class WindowsDriveReaderTests {
  private static readonly ADDON: string = "{ readDriveTarget: drive => drive === \"Z:\" ? null : `device of ${drive}` }";

  @TestMethod
  public async readsWhatADriveStandsForAndNullForOneThatIsAbsentOrIsNoDrive(): Promise<void> {
    await using fake = await AddonModuleFixture.createAsync(WindowsDriveReaderTests.ADDON);
    const reader = new WindowsDriveReader("win32", fake.file);

    Assert.areEqual("device of C:", reader.readTarget("C:"));
    Assert.isNull(reader.readTarget("Z:"));
    Assert.isTrue(["", "C", "C:\\", "CC:", "1:", "CON", "\\\\server\\share"].every(t => Object.isNull(reader.readTarget(t))));
  }

  @TestMethod
  @TestData("darwin")
  @TestData("linux")
  public answersNullWithoutLoadingTheAddonOnAnotherSystem(platform: string): void {
    Assert.isNull(new WindowsDriveReader(platform, "missing.node").readTarget("C:"));
  }

  @TestMethod
  public async refusesAValueItDoesNotExpect(): Promise<void> {
    await using fake = await AddonModuleFixture.createAsync("{ readDriveTarget: () => 5 }");

    Assert.throws(() => new WindowsDriveReader("win32", fake.file).readTarget("C:"), AddonUnexpectedValueException);
  }

  @TestMethod
  @PlatformFixture.posixOnly()
  public knowsNoDriveOnMacosAndLinux(): void {
    Assert.isNull(WindowsDriveReader.create().readTarget("C:"));
  }

  @TestMethod
  @PlatformFixture.windowsOnly()
  public readsTheSystemDriveAsALocalVolumeOnWindows(): void {
    const target = WindowsDriveReader.create().readTarget((process.env["SystemDrive"] ?? "C:").toUpperCase());

    Assert.isTrue(target?.startsWith("\\Device\\HarddiskVolume") === true, `The drive stands for ${target}.`);
  }
}
