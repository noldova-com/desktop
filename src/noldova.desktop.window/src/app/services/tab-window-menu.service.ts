/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, inject } from "@angular/core";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { MenuItem } from "../models/menu-item.js";
import { MenuService } from "./menu.service.js";
import { OtherWindowsService } from "./other-windows.service.js";

@Injectable({ providedIn: "root" })
export class TabWindowMenuService {
  private readonly others: OtherWindowsService = inject(OtherWindowsService);

  public constructor() {
    inject(MenuService).provideGroup(Resources.tabWindowsGroup, () => this.items());
  }

  private items(): readonly MenuItem[] {
    return [
      MenuItem.ofCommand(Resources.moveTabToWindowCommand, {}, Resources.newWindowTitle),
      ...this.others.windows().map(t => MenuItem.ofCommand(Resources.moveTabToWindowCommand, { [Resources.windowArgument]: t.key }, String.isNullOrWhitespace(t.title) ? Resources.untitledWindow : t.title))
    ];
  }
}
