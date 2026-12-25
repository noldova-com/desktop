/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { Condition } from "../fixtures/condition.fixture.js";
import type { FakeElectron } from "../fixtures/fake-electron.fixture.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";

@TestClass
export class ApplicationMenuTests {
  @TestMethod
  public async setsTheStandardMenuOnlyOnMacOSLeavingCommandWToTheWindow(): Promise<void> {
    const windows = await MainProcessStartFixture.startReadyAsync("win32");
    const mac = await MainProcessStartFixture.startReadyAsync("darwin");
    const [app] = mac.menu.templates.find(t => t === mac.menu.menu) ?? [];

    Assert.isNull(windows.menu.menu);
    Assert.areEqual(JSON.stringify([
      {
        label: app?.label, submenu: [{ label: "About Noldova Desktop Sample" }, { type: "separator" }, { role: "services" }, { type: "separator" },
          { role: "hide" }, { role: "hideOthers" }, { role: "unhide" }, { type: "separator" }, { role: "quit" }]
      },
      {
        label: "Edit", submenu: [{ role: "undo" }, { role: "redo" }, { type: "separator" }, { role: "cut" }, { role: "copy" }, { role: "paste" }, { role: "pasteAndMatchStyle" },
          { role: "delete" }, { role: "selectAll" }, { type: "separator" }, { label: "Speech", submenu: [{ role: "startSpeaking" }, { role: "stopSpeaking" }] }]
      },
      {
        label: "Window", role: "window", submenu: [{ role: "minimize" }, { role: "zoom" }, { type: "separator" },
          { role: "close", label: "Close Window", accelerator: "Command+Shift+W" }, { type: "separator" }, { role: "front" }]
      }
    ]), JSON.stringify(mac.menu.menu));
  }

  @TestMethod
  public async opensAboutInTheWindowUsedLastAndInANewOneWhenNoneIsOpen(): Promise<void> {
    const electron = await MainProcessStartFixture.startReadyAsync("darwin");
    const window = MainProcessStartFixture.firstWindow(electron);
    await MainProcessStartFixture.showAsync(electron, "darwin", window);

    ApplicationMenuTests.clickAbout(electron);
    const first = await ApplicationMenuTests.takeAsync(electron, window.id);
    const calls = [electron.app.calls.filter(t => t === "show").length, window.calls.filter(t => t === "focus").length];
    window.destroy();
    ApplicationMenuTests.clickAbout(electron);
    await Condition.waitAsync(() => electron.windows.length > 1);
    const second = await ApplicationMenuTests.takeAsync(electron, 2);

    const expected = JSON.stringify({ name: "desktop.openAbout", arguments: null });
    Assert.areEqual(expected, JSON.stringify(first));
    Assert.areEqual(1, window.webContents.sent.filter(t => t[0] === "desktop:commandWaiting").length);
    Assert.areEqual(JSON.stringify([1, 1]), JSON.stringify(calls));
    Assert.areEqual(expected, JSON.stringify(second));
  }

  private static clickAbout(electron: FakeElectron): void {
    const submenu = electron.menu.templates.find(t => t === electron.menu.menu)?.[0]?.submenu;
    Assert.isTrue(Array.isArray(submenu));
    MainProcessStartFixture.click(submenu[0]);
  }

  private static async takeAsync(electron: FakeElectron, windowId: number): Promise<unknown> {
    return await electron.ipcMain.invoke("desktop:takeCommand", MainProcessStartFixture.trustedEvent("darwin", windowId));
  }
}
