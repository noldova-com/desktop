/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { productName } from "../../../../../_build/generated/product";
import { ProductName } from "../../../src/app/models/product-name";
import { ShellMenus } from "../../../src/app/models/shell-menus";

describe("ShellMenus", () => {
  it("declares the shell's menus, with the menu bar's places first, the editing group only where the system does not give one, the text field menu everywhere and Check for updates in Help or the macOS application menu", () => {
    const mac = ShellMenus.of(true);
    const other = ShellMenus.of(false);

    expect([mac.moduleId, other.moduleId]).toEqual(["desktop", "desktop"]);
    expect(mac.places).toEqual(other.places);
    expect(mac.places.filter(t => t.isMenuBar).map(t => t.name)).toEqual(["desktop.file", "desktop.edit", "desktop.view", "desktop.window", "desktop.help"]);
    expect(mac.places.length).toBe(21);
    expect(mac.groups.filter(t => t.place === "desktop.link").map(t => [t.name, t.items.map(u => u.command)]))
      .toEqual([["desktop.linkOpen", ["desktop.openLinkInApp", "desktop.openLinkInBrowser"]]]);
    expect(mac.groups.filter(t => t.place === "desktop.selection").map(t => [t.name, t.items.map(u => u.command)]))
      .toEqual([["desktop.selectionCopy", ["desktop.copy", "desktop.copyAsMarkdown"]]]);
    expect(mac.groups.filter(t => t.place === "desktop.page").map(t => [t.name, t.isDynamic, t.items.map(u => u.command)])).toEqual([
      ["desktop.pageLink", false, ["desktop.copyLinkAddress"]],
      ["desktop.pagePicture", false, ["desktop.savePicture", "desktop.copyPicture", "desktop.copyPictureAddress"]],
      ["desktop.pageMedia", false, ["desktop.playMedia", "desktop.pauseMedia", "desktop.muteMedia", "desktop.unmuteMedia", "desktop.loopMedia", "desktop.stopLoopingMedia",
        "desktop.showMediaControls", "desktop.hideMediaControls", "desktop.openPictureInPicture"]],
      ["desktop.pageMediaAddress", false, ["desktop.copyVideoAddress", "desktop.copySoundAddress"]],
      ["desktop.pageSpelling", true, []],
      ["desktop.pageEditing", false, ["desktop.cutInPage", "desktop.copyInPage", "desktop.pasteInPage", "desktop.pastePlainInPage", "desktop.selectAllInPage"]],
      ["desktop.pageAddress", false, ["desktop.copyPageAddress"]],
      ["desktop.pageInspect", false, ["desktop.inspectPage"]]
    ]);
    expect(mac.places.find(t => t.name === "desktop.page")?.isMenuBar).toBe(false);
    expect(mac.places.find(t => t.name === "desktop.field")?.isMenuBar).toBe(false);
    expect(mac.groups.some(t => t.name === "desktop.editing")).toBe(false);
    expect(other.groups.slice(2, -2)).toEqual(mac.groups.slice(1));
    expect([other.groups[0]?.name, other.groups[0]?.place, other.groups[0]?.items.map(t => t.command)]).toEqual(["desktop.updates", "desktop.help", ["desktop.checkForUpdates"]]);
    expect([mac.groups[0]?.name, mac.groups[0]?.place, mac.groups[0]?.items.map(t => t.command)]).toEqual(["desktop.updates", "desktop.app", ["desktop.checkForUpdates"]]);
    expect([other.groups[1]?.name, other.groups[1]?.place, other.groups[1]?.items.map(t => t.command)])
      .toEqual(["desktop.editing", "desktop.edit", ["desktop.undo", "desktop.redo", "desktop.cut", "desktop.copy", "desktop.paste", "desktop.selectAll"]]);
    expect([mac.groups[1]?.name, mac.groups[1]?.place, mac.groups[1]?.isDynamic]).toEqual(["desktop.fieldSpelling", "desktop.field", true]);
    expect([mac.groups[2]?.name, mac.groups[2]?.place, mac.groups[2]?.items.map(t => t.command)])
      .toEqual(["desktop.fieldEditing", "desktop.field", ["desktop.cut", "desktop.copy", "desktop.paste", "desktop.selectAll"]]);
    expect(mac.groups.filter(t => t.place === "desktop.app").map(t => t.name)).toEqual(["desktop.updates", "desktop.settings", "desktop.commandLine"]);
    expect(mac.groups.filter(t => t.place === "desktop.file").map(t => [t.name, t.items.map(u => u.command)]))
      .toEqual([["desktop.new", ["desktop.newWindow"]], ["desktop.close", ["desktop.closeTab"]]]);
    expect(other.groups.filter(t => t.place === "desktop.file").map(t => [t.name, t.items.map(u => u.command)]))
      .toEqual([["desktop.new", ["desktop.newWindow"]], ["desktop.close", ["desktop.closeTab"]], ["desktop.quit", ["desktop.quit"]]]);
    expect(other.groups.filter(t => t.place === "desktop.help").map(t => [t.name, t.items.map(u => u.command)]))
      .toEqual([["desktop.updates", ["desktop.checkForUpdates"]], ["desktop.support", ["desktop.openLogFolder", "desktop.copyDetails"]],
        ["desktop.about", ["desktop.openAbout"]]]);
    expect(mac.groups.filter(t => t.place === "desktop.help").map(t => [t.name, t.items.map(u => u.command)])).toEqual([["desktop.support", ["desktop.openLogFolder", "desktop.copyDetails"]]]);
    expect(mac.groups.filter(t => t.isDynamic).map(t => t.name)).toContain("desktop.tabToolbars");
    expect(mac.groups.filter(t => t.isDynamic).length).toBe(10);
  });

  it("puts Maximize or restore the dock in the View menu right after the docks it shows or hides, in a group of its own, under the command's own title", () => {
    const groups = ShellMenus.of(false).groups;
    const docks = groups.findIndex(t => t.name === "desktop.docks");

    expect(groups.slice(docks, docks + 2).map(t => [t.name, t.place, t.items.map(u => [u.command, u.label])])).toEqual([
      ["desktop.docks", "desktop.view", [["desktop.toggleLeftDock", "Left dock"], ["desktop.toggleRightDock", "Right dock"], ["desktop.toggleBottomDock", "Bottom dock"]]],
      ["desktop.maximizeDock", "desktop.view", [["desktop.maximizeDock", null]]]
    ]);
  });

  it("puts the panels in the View menu right after the docks' rows, and their submenu outside the menu bar", () => {
    const menus = ShellMenus.of(true);
    const view = menus.groups.filter(t => t.place === "desktop.view").map(t => t.name);
    const place = menus.places.find(t => t.name === "desktop.panels");

    expect(view.slice(view.indexOf("desktop.docks"), view.indexOf("desktop.bottomDock") + 1)).toEqual(["desktop.docks", "desktop.maximizeDock", "desktop.viewPanels", "desktop.bottomDock"]);
    expect([place?.title, place?.isMenuBar]).toEqual(["Panels", false]);
    expect(menus.groups.filter(t => t.name === "desktop.viewPanels" || t.place === "desktop.panels").map(t => [t.name, t.isDynamic])).toEqual([["desktop.viewPanels", true], ["desktop.panelList", true]]);
  });

  it("names every group and its places as the build and WINDOW.md list them for apps and modules", () => {
    const groups = [...ShellMenus.of(true).groups, ...ShellMenus.of(false).groups];
    const names = [...new Set(groups.map(t => t.name))].sort();

    expect(names.map(t => [t, [...new Set(groups.filter(u => u.name === t).map(u => u.place))]])).toEqual([
      ["desktop.about", ["desktop.help"]],
      ["desktop.autoHideDock", ["desktop.tab"]],
      ["desktop.bottomDock", ["desktop.view"]],
      ["desktop.close", ["desktop.file"]],
      ["desktop.commandLine", ["desktop.app"]],
      ["desktop.docks", ["desktop.view"]],
      ["desktop.editing", ["desktop.edit"]],
      ["desktop.fieldEditing", ["desktop.field"]],
      ["desktop.fieldSpelling", ["desktop.field"]],
      ["desktop.groups", ["desktop.view"]],
      ["desktop.layout", ["desktop.view"]],
      ["desktop.layoutDocks", ["desktop.layoutMenu"]],
      ["desktop.layoutReset", ["desktop.layoutMenu"]],
      ["desktop.layoutViews", ["desktop.layoutMenu"]],
      ["desktop.linkOpen", ["desktop.link"]],
      ["desktop.maximizeDock", ["desktop.view"]],
      ["desktop.modules", ["desktop.view"]],
      ["desktop.new", ["desktop.file"]],
      ["desktop.notifications", ["desktop.view"]],
      ["desktop.pageAddress", ["desktop.page"]],
      ["desktop.pageEditing", ["desktop.page"]],
      ["desktop.pageInspect", ["desktop.page"]],
      ["desktop.pageLink", ["desktop.page"]],
      ["desktop.pageMedia", ["desktop.page"]],
      ["desktop.pageMediaAddress", ["desktop.page"]],
      ["desktop.pagePicture", ["desktop.page"]],
      ["desktop.pageSpelling", ["desktop.page"]],
      ["desktop.panelList", ["desktop.panels"]],
      ["desktop.quit", ["desktop.file"]],
      ["desktop.search", ["desktop.view"]],
      ["desktop.selectionCopy", ["desktop.selection"]],
      ["desktop.settings", ["desktop.app"]],
      ["desktop.support", ["desktop.help"]],
      ["desktop.tabArrange", ["desktop.tab"]],
      ["desktop.tabClose", ["desktop.tab"]],
      ["desktop.tabDestinations", ["desktop.tabMoveTo"]],
      ["desktop.tabDockSides", ["desktop.tabDock"]],
      ["desktop.tabSetList", ["desktop.tabSetChoices"]],
      ["desktop.tabSplitEdges", ["desktop.tabSplit"]],
      ["desktop.tabToolbars", ["desktop.tab"]],
      ["desktop.tabWindowList", ["desktop.tabWindows"]],
      ["desktop.toolbarHide", ["desktop.toolbar"]],
      ["desktop.toolbarList", ["desktop.toolbars"]],
      ["desktop.toolbarMove", ["desktop.toolbar"]],
      ["desktop.toolbarsSubmenu", ["desktop.toolbar"]],
      ["desktop.updates", ["desktop.app", "desktop.help"]],
      ["desktop.viewPanels", ["desktop.view"]],
      ["desktop.viewToolbars", ["desktop.view"]]
    ]);
  });

  it("hides the commands of hidden groups, but not one a shown group also runs", () => {
    const hidden = (...names: readonly string[]): readonly string[] => [...ShellMenus.commandsHiddenBy(names, false)];

    expect(hidden()).toEqual([]);
    expect(hidden("desktop.maximizeDock", "desktop.tabToolbars")).toEqual(["desktop.maximizeDock"]);
    expect(hidden("desktop.docks")).toEqual([]);
    expect(hidden("desktop.docks", "desktop.layoutDocks")).toEqual(["desktop.toggleLeftDock", "desktop.toggleRightDock", "desktop.toggleBottomDock"]);
    expect(hidden("desktop.editing")).toEqual(["desktop.undo", "desktop.redo"]);
    expect([...ShellMenus.commandsHiddenBy(["desktop.editing"], true)]).toEqual([]);
  });

  it("declares the layout menu outside the menu bar, with the docks, then the views the window lists, then Reset the layout", () => {
    const menus = ShellMenus.of(false);
    const place = menus.places.find(t => t.name === "desktop.layoutMenu");

    expect([place?.title, place?.icon, place?.isMenuBar]).toEqual(["Layout", "dashboard", false]);
    expect(menus.groups.filter(t => t.place === "desktop.layoutMenu").map(t => [t.name, t.isDynamic, t.items.map(u => [u.command, u.label])])).toEqual([
      ["desktop.layoutDocks", false, [["desktop.toggleLeftDock", "Left dock"], ["desktop.toggleRightDock", "Right dock"], ["desktop.toggleBottomDock", "Bottom dock"]]],
      ["desktop.layoutViews", true, []],
      ["desktop.layoutReset", false, [["desktop.resetLayout", null]]]
    ]);
  });

  it("titles the macOS application menu with the name the window started with, which the window learns only after its code has loaded", () => {
    ProductName.use("Another Product");
    try {
      expect(ShellMenus.of(true).places.find(t => t.name === "desktop.app")?.title).toBe("Another Product");
    }
    finally {
      ProductName.use(productName);
    }
  });
});
