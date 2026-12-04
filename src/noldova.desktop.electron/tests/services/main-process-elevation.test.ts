/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { join } from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { DataDirectory, DataDirectoryLocator } from "@noldova/desktop.runtime";

import { FakeDeviceFiles } from "../fixtures/fake-device-files.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { FakeMainProcessEnvironment } from "../fixtures/fake-main-process-environment.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { PreloadArgumentFixture } from "../fixtures/preload-argument.fixture.js";

@TestClass
export class MainProcessElevationTests {
  private static readonly HOME: string = "/home/sam";

  @TestMethod
  public async takesItsOwnDataDirectoryProfileAndLockAsAdministratorOnWindowsWithThePersonsSettingsToStartFrom(): Promise<void> {
    const electron = new FakeElectron();
    const process = new FakeMainProcessEnvironment("win32", ["electron", "main.js"], {}, MainProcessElevationTests.HOME);
    process.elevation = true;
    const person = DataDirectoryLocator.locate(false, {}, process.homeFolder, MainProcessStartFixture.checkoutRoot());
    const elevated = new DataDirectory(`${person.root}-elevated`);

    const [settings] = await MainProcessStartFixture.startAsync(electron, process);

    Assert.areEqual(elevated.root, settings?.dataDirectory.root);
    Assert.areEqual(person.root, settings?.settingsSource?.root);
    Assert.areEqual(JSON.stringify([`setPath userData ${elevated.profileFolder}`, "requestSingleInstanceLock"]),
      JSON.stringify(electron.app.calls.filter(t => t.startsWith("setPath") || t === "requestSingleInstanceLock")));
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process, "This instance runs as administrator, beside the person's own, with its own data directory, ").length);
  }

  @TestMethod
  @TestData(true, 0)
  @TestData(false, 1)
  public async createsNoUpdaterAsAdministrator(isElevated: boolean, created: number): Promise<void> {
    const process = new FakeMainProcessEnvironment("win32", ["electron", "main.js"], {}, MainProcessElevationTests.HOME);
    process.elevation = isElevated;
    const feeds: string[] = [];

    await MainProcessStartFixture.startAsync(new FakeElectron(), process, undefined, undefined, undefined, undefined, undefined, undefined, (_, feed) => {
      feeds.push(feed);
      return null;
    });

    Assert.areEqual(created, feeds.length);
    Assert.areEqual(1 - created, MainProcessStartFixture.readErrors(process, "Updates are off in this instance, which runs as administrator; the person's own instance checks for them.").length);
  }

  @TestMethod
  @TestData("win32", 1)
  @TestData("darwin", 0)
  @TestData("linux", 0)
  public async takesThePersonsDataDirectoryProfileAndLockWhenItIsNotAdministrator(platform: string, reads: number): Promise<void> {
    const electron = new FakeElectron();
    const process = new FakeMainProcessEnvironment(platform, ["electron", "main.js"]);
    const person = DataDirectoryLocator.locate(false, {}, process.homeFolder, MainProcessStartFixture.checkoutRoot());

    const [settings] = await MainProcessStartFixture.startAsync(electron, process);

    Assert.areEqual(person.root, settings?.dataDirectory.root);
    Assert.isNull(settings?.settingsSource ?? null);
    Assert.areEqual(JSON.stringify([`setPath userData ${person.profileFolder}`, "requestSingleInstanceLock"]),
      JSON.stringify(electron.app.calls.filter(t => t.startsWith("setPath") || t === "requestSingleInstanceLock")));
    Assert.areEqual(reads, process.elevationReads);
  }

  @TestMethod
  public async startsAsThePersonsInstanceAndLogsWhyWhenItCannotReadItsToken(): Promise<void> {
    const process = new FakeMainProcessEnvironment("win32", ["electron", "main.js"], {}, MainProcessElevationTests.HOME);
    process.elevation = new Error("GetTokenInformation failed with Windows error 5.");
    const person = DataDirectoryLocator.locate(false, {}, process.homeFolder, MainProcessStartFixture.checkoutRoot());

    const [settings] = await MainProcessStartFixture.startAsync(new FakeElectron(), process);

    Assert.areEqual(person.root, settings?.dataDirectory.root);
    Assert.isNull(settings?.settingsSource ?? null);
    Assert.areEqual(1, MainProcessStartFixture.readErrors(process,
      "Whether this process runs as administrator could not be read, so it starts as the person's own instance: Error: GetTokenInformation failed with Windows error 5.").length);
  }

  @TestMethod
  public async addsElevatedToTheDataDirectoryAndProfileItIsGiven(): Promise<void> {
    const electron = new FakeElectron();
    const data = join(MainProcessStartFixture.checkoutRoot(), "test-data");
    const profile = join(MainProcessStartFixture.checkoutRoot(), "test-profile");
    const process = new FakeMainProcessEnvironment("win32", ["electron", `--data-dir=${data}`, `--user-data-dir=${profile}`]);
    process.elevation = true;

    const [settings] = await MainProcessStartFixture.startAsync(electron, process);

    Assert.areEqual(`${data}-elevated`, settings?.dataDirectory.root);
    Assert.areEqual(data, settings?.settingsSource?.root);
    Assert.areEqual(JSON.stringify([`setPath userData ${profile}-elevated`, "requestSingleInstanceLock"]),
      JSON.stringify(electron.app.calls.filter(t => t.startsWith("setPath") || t === "requestSingleInstanceLock")));
  }

  @TestMethod
  @TestData(true, "elevated-window-list.json", "elevated-window-state.json", "elevated-device-state.json", "window-", "device-state.json")
  @TestData(false, "window-list.json", "window-state.json", "device-state.json", "elevated-", "elevated-device-state.json")
  public async keepsItsWindowsAndDeviceStateApartFromThePersonsAndTellsTheWindowWhetherItIsAdministrator(isElevated: boolean, list: string, state: string, deviceState: string,
    other: string, otherDeviceState: string): Promise<void> {
    const process = new FakeMainProcessEnvironment("win32");
    process.elevation = isElevated;
    const files = new FakeDeviceFiles();

    const electron = await MainProcessStartFixture.startReadyAsync("win32", undefined, undefined, undefined, process, files);

    const names = files.created.map(t => t.fileName);
    Assert.isTrue(names.includes(list) && names.includes(state) && names.includes(deviceState), JSON.stringify(names));
    Assert.isFalse(names.some(t => t.startsWith(other) || t === otherDeviceState), JSON.stringify(names));
    Assert.areEqual(isElevated, PreloadArgumentFixture.read(MainProcessStartFixture.firstWindow(electron).options.webPreferences?.additionalArguments).readBoolean("isElevated"));
  }
}
