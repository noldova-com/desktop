/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, inject } from "@angular/core";

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";

import { Resources } from "../../resources.js";
import type { CommandRow } from "../models/command-row.js";
import { DocumentTab } from "../models/layout/document-tab.js";
import type { TabSet } from "../models/layout/tab-set.js";
import { MenuItem } from "../models/menu-item.js";
import { LayoutService } from "./layout.service.js";
import { MenuService } from "./menu.service.js";
import { TabSetService } from "./tab-set.service.js";

@Injectable({ providedIn: "root" })
export class TabSetMenuService {
  private readonly layout: LayoutService = inject(LayoutService);
  private readonly menus: MenuService = inject(MenuService);
  private readonly sets: TabSetService = inject(TabSetService);

  public constructor() {
    this.menus.provideGroup(Resources.tabSetChoicesGroup, t => this.choicesFor(t));
  }

  public rowsOf(set: TabSet): readonly CommandRow[] {
    const last = this.layout.shownTabsOf(set.id).at(-1);
    if (Object.isUndefined(last))
      return [];
    const context: JsonObject = {
      [Resources.tabArgument]: last.key, [last instanceof DocumentTab ? Resources.documentArgument : Resources.viewArgument]: last.name,
      ...Object.isUndefined(last.instance) ? {} : { [Resources.instanceArgument]: last.instance }
    };
    return this.menus.resolve(Resources.tabSetMenu, context).flatMap(t => t.rows).filter(t => !t.isSubmenu);
  }

  private choicesFor(context: JsonObject): readonly MenuItem[] {
    const tab = this.sets.tabOf(context);
    if (Object.isNull(tab))
      return [];
    const own = this.sets.sets().of(tab);
    return [
      MenuItem.ofCommand(Resources.addTabToSetCommand, {}, Resources.newTabSetLabel),
      ...this.sets.sets().sets.filter(t => t !== own).map(t => MenuItem.ofCommand(Resources.addTabToSetCommand, { [Resources.tabSetArgument]: t.id }, t.title))
    ];
  }
}
