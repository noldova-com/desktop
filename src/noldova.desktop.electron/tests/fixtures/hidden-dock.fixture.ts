/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Condition } from "./condition.fixture.js";
import { FakeDeviceIdentity } from "./fake-device-identity.fixture.js";
import { FakeDockHost } from "./fake-dock-host.fixture.js";
import type { FakeMainProcessWindow } from "./fake-main-process-window.fixture.js";
import { MainProcessStartFixture } from "./main-process-start.fixture.js";
import { TrayFixture } from "./tray.fixture.js";

export class HiddenDockFixture {
  public readonly tray: TrayFixture;
  public readonly dock: FakeDockHost;
  public readonly window: FakeMainProcessWindow;

  private constructor(tray: TrayFixture, dock: FakeDockHost, window: FakeMainProcessWindow) {
    this.tray = tray;
    this.dock = dock;
    this.window = window;
  }

  public static async closeLastMacWindowAsync(isHiding: boolean, offSetting: string | null = null): Promise<HiddenDockFixture> {
    const tray = new TrayFixture("darwin");
    const dock = new FakeDockHost();
    tray.electron.app.dock = dock;
    await tray.startAsync();
    const window = MainProcessStartFixture.firstWindow(tray.electron);
    if (!isHiding)
      tray.send("settingsChanged", { name: "desktop.hideDockWithoutWindows", device: FakeDeviceIdentity.ID, value: false, isSet: true });
    if (!Object.isNull(offSetting))
      tray.send("settingsChanged", { name: offSetting, device: FakeDeviceIdentity.ID, value: false, isSet: true });
    await MainProcessStartFixture.showAsync(tray.electron, "darwin", window);
    window.close();
    await MainProcessStartFixture.answerSaveAsync(tray.electron, "darwin", window, 1);
    await Condition.waitAsync(() => window.isGone);
    return new HiddenDockFixture(tray, dock, window);
  }
}
