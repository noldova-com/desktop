/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { BrowserWindowConstructorOptions } from "electron";

import { FakeMainProcessWindow } from "./fake-main-process-window.fixture.js";
import type { FakeWindowSession } from "./fake-window-session.fixture.js";

export class ClosedWhileLoadingWindow extends FakeMainProcessWindow {
  public static readonly message: string = "ERR_FAILED (-2) loading the window's page";

  private readonly loads: Promise<void>[];

  public constructor(options: BrowserWindowConstructorOptions, contentsId: number, session: FakeWindowSession, loads: Promise<void>[]) {
    super(options, contentsId, session);
    this.loads = loads;
  }

  public override loadURL(url: string): Promise<void> {
    this.loadedUrl = url;
    this.webContents.destroyed = true;
    const load = Promise.reject(new Error(ClosedWhileLoadingWindow.message));
    this.loads.push(load);
    return load;
  }
}
