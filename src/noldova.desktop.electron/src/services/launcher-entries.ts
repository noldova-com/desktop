/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IApplicationHost } from "../interfaces/i-application-host.js";
import type { IMenuHost } from "../interfaces/i-menu-host.js";
import type { TaskbarIdentity } from "../models/taskbar-identity.js";
import { Resources } from "../resources.js";

export class LauncherEntries {
  public static install(app: IApplicationHost, menu: IMenuHost, platform: string, isManyWindows: boolean, taskbar: TaskbarIdentity, openNew: () => void): void {
    if (platform === Resources.windowsPlatform)
      app.setUserTasks(isManyWindows ? [taskbar.toNewWindowTask()] : []);
    else if (platform === Resources.macPlatform && isManyWindows)
      app.dock?.setMenu(menu.buildFromTemplate([{ label: Resources.newWindowDockLabel, click: () => openNew() }]));
  }
}
