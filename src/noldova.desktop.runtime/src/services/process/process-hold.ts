/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IWindowsProcessApi } from "../../interfaces/i-windows-process-api.js";
import { Resources } from "../../resources.js";
import { WindowsProcessApi } from "./windows-process-api.js";

export class ProcessHold implements Disposable {
  private readonly release: () => void;

  private constructor(release: () => void) {
    this.release = release;
  }

  public static open(platform: string, processId: number, windows: Pick<IWindowsProcessApi, "openProcess" | "closeHandle"> = WindowsProcessApi.create()): ProcessHold | null {
    if (platform !== Resources.windowsPlatform)
      return new ProcessHold(() => undefined);
    const handle = windows.openProcess(processId, Resources.windowsQueryAccess);
    return Object.isBigInt(handle) ? new ProcessHold(() => windows.closeHandle(handle)) : null;
  }

  public [Symbol.dispose](): void {
    this.release();
  }
}
