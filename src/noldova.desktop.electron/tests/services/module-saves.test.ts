/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { Condition } from "../fixtures/condition.fixture.js";
import { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import type { FakeMainProcessWindow } from "../fixtures/fake-main-process-window.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";

@TestClass
export class ModuleSavesTests {
  @TestMethod
  public async asksEveryOtherWindowToSaveTheModulesAndNamesTheWindowThatCouldNot(): Promise<void> {
    const { electron, first, second } = await ModuleSavesTests.startAsync();
    second.setPageTitle("Plan — Noldova Desktop Sample");
    const failures = [{ title: "Notes", text: "The disk is full.", isKept: false }];

    const saving = ModuleSavesTests.invoke(electron, first, "desktop:saveModules", ["notes", "tasks"]);
    await Condition.waitAsync(() => ModuleSavesTests.requestsOf(second).length === 1);
    const request = ModuleSavesTests.requestsOf(second)[0];
    ModuleSavesTests.invoke(electron, second, "desktop:updateSaveAnswer", request?.[1], failures);

    Assert.areEqual(JSON.stringify([{ title: "Plan — Noldova Desktop Sample", failures }]), JSON.stringify(await saving));
    Assert.areEqual(JSON.stringify(["notes", "tasks"]), JSON.stringify(request?.[2]));
    Assert.areEqual(0, ModuleSavesTests.requestsOf(first).length);
  }

  @TestMethod
  public async asksNoWindowThatClosedOrHasNothingYetAndCountsOneThatClosesMeanwhileAsSaved(): Promise<void> {
    const { electron, first, second } = await ModuleSavesTests.startAsync();
    ModuleSavesTests.invoke(electron, first, "desktop:windowAction", "NewWindow");
    await Condition.waitAsync(() => electron.windows.length === 3);
    const third = electron.windows[2];
    Assert.isDefined(third);

    const saving = ModuleSavesTests.invoke(electron, first, "desktop:saveModules", ["notes"]);
    await Condition.waitAsync(() => ModuleSavesTests.requestsOf(second).length === 1);
    second.destroy();
    const saved = await saving;
    const alone = await ModuleSavesTests.invoke(electron, first, "desktop:saveModules", ["notes"]);

    Assert.areEqual("[[],[]] [[]]", [saved, alone].map(t => JSON.stringify(ModuleSavesTests.failuresOf(t))).join(" "));
    Assert.areEqual(0, ModuleSavesTests.requestsOf(third).length);
  }

  @TestMethod
  public async answersNothingToAnotherSenderOrForModulesThatAreNoNames(): Promise<void> {
    const { electron, first, second } = await ModuleSavesTests.startAsync();

    const refused = await Promise.all([
      electron.ipcMain.invoke("desktop:saveModules", { ...MainProcessStartFixture.trustedEvent("linux", first.id), senderFrame: null }, ["notes"]),
      ModuleSavesTests.invoke(electron, first, "desktop:saveModules", "notes"),
      ModuleSavesTests.invoke(electron, first, "desktop:saveModules", ["notes", 1])
    ]);

    Assert.areEqual("[null,null,null]", JSON.stringify(refused));
    Assert.areEqual(0, ModuleSavesTests.requestsOf(second).length);
  }

  private static async startAsync(): Promise<{ readonly electron: FakeElectron; readonly first: FakeMainProcessWindow; readonly second: FakeMainProcessWindow }> {
    const electron = new FakeElectron();
    await MainProcessStartFixture.startReadyAsync("linux", undefined, electron, undefined, undefined, undefined, undefined, null, true);
    electron.ipcMain.invoke("desktop:windowAction", MainProcessStartFixture.trustedEvent("linux"), "NewWindow");
    await Condition.waitAsync(() => electron.windows.length === 2);
    for (const window of electron.windows)
      await MainProcessStartFixture.showAsync(electron, "linux", window);
    const [first, second] = electron.windows;
    Assert.isDefined(first);
    Assert.isDefined(second);
    return { electron, first, second };
  }

  private static failuresOf(windows: unknown): readonly unknown[] {
    Assert.isTrue(Array.isArray(windows));
    return windows.map(t => JsonReader.fromValue(t).toJson()["failures"]);
  }

  private static requestsOf(window: FakeMainProcessWindow): readonly (readonly unknown[])[] {
    return window.webContents.sent.filter(t => t[0] === "desktop:updateSaveRequest");
  }

  private static invoke(electron: FakeElectron, window: FakeMainProcessWindow, channel: string, ...values: readonly unknown[]): unknown {
    return electron.ipcMain.invoke(channel, MainProcessStartFixture.trustedEvent("linux", window.id), ...values);
  }
}
