/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ContentPadding } from "../enums/content-padding.js";
import { DockSide } from "../enums/dock-side.js";
import type { IProductTitleBar } from "../interfaces/i-product-title-bar.js";
import { Resources } from "../../resources.js";
import type { Tab } from "./layout/tab.js";
import { TabLabel } from "./layout/tab-label.js";
import { ViewTab } from "./layout/view-tab.js";
import { ViewContribution } from "./view-contribution.js";

export class ShellViews {
  public static readonly tabs: ViewContribution = new ViewContribution(
    Resources.tabsView, Resources.tabsViewTitle, Resources.tabsViewGlyph, DockSide.Left, false,
    () => import("../components/tab-list/tab-list.component.js").then(t => t.TabListComponent),
    ContentPadding.None);
  public static readonly tabsTab: ViewTab = new ViewTab(Resources.tabsView);
  public static readonly tabsLabel: TabLabel = new TabLabel(Resources.tabsViewTitle, Resources.tabsViewGlyph);

  public static isTabsOffered(titleBar: IProductTitleBar): boolean {
    return titleBar.documentTabs && titleBar.tabStyle === Resources.browserTabStyle;
  }

  public static find(tab: Tab): ViewContribution | null {
    return tab.equals(ShellViews.tabsTab) ? ShellViews.tabs : null;
  }
}
