/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { BrowserWindowConstructorOptions } from "electron";

import { ClosedWhileLoadingWindow } from "./closed-while-loading-window.fixture.js";
import { FakeElectron } from "./fake-electron.fixture.js";

export class ClosedWhileLoadingElectron extends FakeElectron {
  public readonly loads: Promise<void>[] = [];

  public override createWindow(options: BrowserWindowConstructorOptions): ClosedWhileLoadingWindow {
    const window = new ClosedWhileLoadingWindow(options, this.windows.length + 1, this.windowSession, this.loads);
    this.windows.push(window);
    return window;
  }
}
