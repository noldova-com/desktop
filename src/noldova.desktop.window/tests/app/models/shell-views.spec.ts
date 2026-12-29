/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TabListComponent } from "../../../src/app/components/tab-list/tab-list.component";
import { ContentPadding } from "../../../src/app/enums/content-padding";
import { DockSide } from "../../../src/app/enums/dock-side";
import { ViewTab } from "../../../src/app/models/layout/view-tab";
import { ShellViews } from "../../../src/app/models/shell-views";

describe("ShellViews", () => {
  it("has the tabs as the shell's view, at the left and closed until it is chosen, labelled with its title and glyph", async () => {
    const { tabs, tabsLabel, tabsTab } = ShellViews;

    expect([tabs.name, tabs.defaultSide, tabs.isShownByDefault, tabs.padding]).toEqual(["desktop.tabs", DockSide.Left, false, ContentPadding.None]);
    expect([tabsTab.name, tabsLabel.title, tabsLabel.icon]).toEqual(["desktop.tabs", "Tabs", "tab"]);
    expect(await tabs.loadComponent()).toBe(TabListComponent);
  });

  it("offers the tabs only where the tabs of the documents stand in the title bar in a browser's style", () => {
    expect([{ documentTabs: true, tabStyle: "browser" as const }, { documentTabs: true }, { documentTabs: false, tabStyle: "browser" as const }].map(t => ShellViews.isTabsOffered({ name: null, icon: null, ...t }))).toEqual([true, false, false]);
  });

  it("finds its own view and no other", () => {
    expect([ShellViews.find(ShellViews.tabsTab), ShellViews.find(new ViewTab("files.tree"))]).toEqual([ShellViews.tabs, null]);
  });
});
