/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IMenuHost } from "../interfaces/i-menu-host.js";
import type { MainProcessSettings } from "../models/main-process-settings.js";
import { MenuBarTemplate } from "./menu-bar-template.js";

export class ApplicationMenu {
  public static install(menu: IMenuHost, settings: MainProcessSettings, openAbout: () => void): void {
    menu.setApplicationMenu(settings.isMac ? menu.buildFromTemplate(MenuBarTemplate.standard(openAbout)) : null);
  }
}
