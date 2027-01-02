/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { EditAction, WebViewMenuAction } from "@noldova/desktop.protocol";

import { BottomDockSpan } from "../enums/bottom-dock-span.js";
import { DockSide } from "../enums/dock-side.js";
import { PageAddress } from "../enums/page-address.js";
import { PanelEdge } from "../enums/panel-edge.js";
import { ToolbarMove } from "../enums/toolbar-move.js";
import { MenuDeclarations } from "./menu-declarations.js";
import { MenuGroup } from "./menu-group.js";
import { MenuItem } from "./menu-item.js";
import { MenuPlace } from "./menu-place.js";
import { ProductName } from "./product-name.js";
import { Resources } from "../../resources.js";

export class ShellMenus {
  private static readonly PLACES: readonly MenuPlace[] = [
    new MenuPlace(Resources.fileMenu, Resources.fileMenuTitle, true),
    new MenuPlace(Resources.editMenu, Resources.editMenuTitle, true),
    new MenuPlace(Resources.viewMenu, Resources.viewMenuTitle, true),
    new MenuPlace(Resources.windowMenu, Resources.windowMenuTitle, true),
    new MenuPlace(Resources.helpMenu, Resources.helpMenuTitle, true),
    new MenuPlace(Resources.tabMenu, Resources.tabMenuTitle, false),
    new MenuPlace(Resources.fieldMenu, Resources.fieldMenuTitle, false),
    new MenuPlace(Resources.linkMenu, Resources.linkMenuTitle, false),
    new MenuPlace(Resources.selectionMenu, Resources.selectionMenuTitle, false),
    new MenuPlace(Resources.pageMenu, Resources.pageMenuTitle, false),
    new MenuPlace(Resources.tabMoveToMenu, Resources.moveToLabel, false, Resources.moveToGlyph),
    new MenuPlace(Resources.tabWindowsMenu, Resources.moveToWindowLabel, false, Resources.newWindowGlyph),
    new MenuPlace(Resources.tabSetChoicesMenu, Resources.addToTabSetLabel, false, Resources.tabSetGlyph),
    new MenuPlace(Resources.tabSetMenu, Resources.tabSetCardLabel, false),
    new MenuPlace(Resources.tabSplitMenu, Resources.splitLabel, false, Resources.splitGlyph),
    new MenuPlace(Resources.tabDockMenu, Resources.dockLabel, false, Resources.dockGlyph),
    new MenuPlace(Resources.panelsMenu, Resources.panelsMenuTitle, false),
    new MenuPlace(Resources.toolbarsMenu, Resources.toolbarsMenuTitle, false),
    new MenuPlace(Resources.toolbarMenu, Resources.toolbarMenuTitle, false),
    new MenuPlace(Resources.layoutMenu, Resources.layoutMenuTitle, false, Resources.layoutMenuGlyph)
  ];
  private static readonly EDITING: MenuGroup = new MenuGroup(Resources.editingGroup, Resources.editMenu, false,
    Object.values(EditAction).map(t => MenuItem.ofCommand(Resources.editCommands[t])));
  private static readonly FIELD_EDITING: MenuGroup = new MenuGroup(Resources.fieldEditingGroup, Resources.fieldMenu, false,
    Resources.fieldEditActions.map(t => MenuItem.ofCommand(Resources.editCommands[t])));
  private static readonly FIELD_SPELLING: MenuGroup = MenuGroup.dynamic(Resources.fieldSpellingGroup, Resources.fieldMenu, false);
  private static readonly GROUPS: readonly MenuGroup[] = [
    new MenuGroup(Resources.newGroup, Resources.fileMenu, false, [MenuItem.ofCommand(Resources.newWindowCommand)]),
    new MenuGroup(Resources.closeGroup, Resources.fileMenu, false, [MenuItem.ofCommand(Resources.closeTabCommand)]),
    new MenuGroup(Resources.searchGroup, Resources.viewMenu, false, [MenuItem.ofCommand(Resources.searchCommand), MenuItem.ofCommand(Resources.showCommandsCommand)]),
    new MenuGroup(Resources.modulesGroup, Resources.viewMenu, false, [MenuItem.ofCommand(Resources.openModulesCommand)]),
    new MenuGroup(Resources.notificationsGroup, Resources.viewMenu, false, [MenuItem.ofCommand(Resources.showNotificationsCommand, {}, Resources.notificationsTitle)]),
    new MenuGroup(Resources.docksGroup, Resources.viewMenu, false,
      Object.values(DockSide).map(t => MenuItem.ofCommand(Resources.toggleDockCommands[t], {}, Resources.dockRowLabels[t]))),
    new MenuGroup(Resources.maximizeDockGroup, Resources.viewMenu, false, [MenuItem.ofCommand(Resources.maximizeDockCommand)]),
    MenuGroup.dynamic(Resources.viewPanelsGroup, Resources.viewMenu, false),
    MenuGroup.dynamic(Resources.panelListGroup, Resources.panelsMenu, false),
    new MenuGroup(Resources.bottomDockGroup, Resources.viewMenu, true, Object.values(BottomDockSpan).map(t => MenuItem.ofCommand(Resources.bottomSpanCommands[t]))),
    new MenuGroup(Resources.groupsGroup, Resources.viewMenu, false, [
      MenuItem.ofCommand(Resources.splitTabCommands[PanelEdge.Right], {}, Resources.splitLabels[PanelEdge.Right]),
      MenuItem.ofCommand(Resources.splitTabCommands[PanelEdge.Bottom], {}, Resources.splitLabels[PanelEdge.Bottom]),
      MenuItem.ofCommand(Resources.moveTabToNextGroupCommand, {}, Resources.moveToNextGroupLabel),
      MenuItem.ofCommand(Resources.moveTabToPreviousGroupCommand, {}, Resources.moveToPreviousGroupLabel),
      MenuItem.ofCommand(Resources.focusNextGroupCommand, {}, Resources.focusNextGroupLabel),
      MenuItem.ofCommand(Resources.focusPreviousGroupCommand, {}, Resources.focusPreviousGroupLabel)
    ]),
    new MenuGroup(Resources.viewToolbarsGroup, Resources.viewMenu, false, [MenuItem.ofSubmenu(Resources.toolbarsMenu)]),
    MenuGroup.dynamic(Resources.toolbarListGroup, Resources.toolbarsMenu, false),
    new MenuGroup(Resources.toolbarMoveGroup, Resources.toolbarMenu, false,
      Object.values(ToolbarMove).map(t => MenuItem.ofCommand(Resources.moveToolbarCommands[t], {}, Resources.moveToolbarLabels[t]))),
    new MenuGroup(Resources.toolbarHideGroup, Resources.toolbarMenu, false, [MenuItem.ofCommand(Resources.hideToolbarCommand, {}, Resources.hideToolbarLabel)]),
    new MenuGroup(Resources.toolbarsSubmenuGroup, Resources.toolbarMenu, false, [MenuItem.ofSubmenu(Resources.toolbarsMenu)]),
    new MenuGroup(Resources.layoutGroup, Resources.viewMenu, false, [MenuItem.ofCommand(Resources.resetLayoutCommand)]),
    new MenuGroup(Resources.layoutDocksGroup, Resources.layoutMenu, false,
      Object.values(DockSide).map(t => MenuItem.ofCommand(Resources.toggleDockCommands[t], {}, Resources.dockRowLabels[t]))),
    MenuGroup.dynamic(Resources.layoutViewsGroup, Resources.layoutMenu, false),
    new MenuGroup(Resources.layoutResetGroup, Resources.layoutMenu, false, [MenuItem.ofCommand(Resources.resetLayoutCommand)]),
    new MenuGroup(Resources.tabArrangeGroup, Resources.tabMenu, false, [
      MenuItem.ofCommand(Resources.keepTabCommand, {}, Resources.keepLabel),
      MenuItem.ofCommand(Resources.renameTabCommand, {}, Resources.renameLabel),
      MenuItem.ofSubmenu(Resources.tabSetChoicesMenu),
      MenuItem.ofCommand(Resources.removeTabFromSetCommand, {}, Resources.leaveTabSetLabel),
      MenuItem.ofSubmenu(Resources.tabMoveToMenu),
      MenuItem.ofSubmenu(Resources.tabWindowsMenu),
      MenuItem.ofSubmenu(Resources.tabSplitMenu),
      MenuItem.ofSubmenu(Resources.tabDockMenu),
      MenuItem.ofCommand(Resources.moveTabLeftCommand, {}, Resources.moveEarlierLabel),
      MenuItem.ofCommand(Resources.moveTabRightCommand, {}, Resources.moveLaterLabel),
      MenuItem.ofCommand(Resources.moveTabToNextGroupCommand, {}, Resources.moveToNextGroupLabel),
      MenuItem.ofCommand(Resources.moveTabToPreviousGroupCommand, {}, Resources.moveToPreviousGroupLabel)
    ]),
    new MenuGroup(Resources.autoHideDockGroup, Resources.tabMenu, false, [MenuItem.ofCommand(Resources.autoHideDockCommand, {}, Resources.autoHideDockLabel)]),
    new MenuGroup(Resources.linkOpenGroup, Resources.linkMenu, false, [
      MenuItem.ofCommand(Resources.openLinkInAppCommand),
      MenuItem.ofCommand(Resources.openLinkInBrowserCommand)
    ]),
    new MenuGroup(Resources.selectionCopyGroup, Resources.selectionMenu, false,
      [MenuItem.ofCommand(Resources.editCommands[EditAction.Copy]), MenuItem.ofCommand(Resources.copyAsMarkdownCommand)]),
    new MenuGroup(Resources.pageLinkGroup, Resources.pageMenu, false, [MenuItem.ofCommand(Resources.pageAddressCommands[PageAddress.Link])]),
    new MenuGroup(Resources.pagePictureGroup, Resources.pageMenu, false, [
      ...ShellMenus.pageItems([WebViewMenuAction.SaveImage, WebViewMenuAction.CopyImage]),
      MenuItem.ofCommand(Resources.pageAddressCommands[PageAddress.Picture])
    ]),
    new MenuGroup(Resources.pageMediaGroup, Resources.pageMenu, false, ShellMenus.pageItems(Resources.pageMediaActions)),
    new MenuGroup(Resources.pageMediaAddressGroup, Resources.pageMenu, false, [
      MenuItem.ofCommand(Resources.pageAddressCommands[PageAddress.Video]),
      MenuItem.ofCommand(Resources.pageAddressCommands[PageAddress.Sound])
    ], false, Resources.pageMediaGroup),
    MenuGroup.dynamic(Resources.pageSpellingGroup, Resources.pageMenu, false),
    new MenuGroup(Resources.pageEditingGroup, Resources.pageMenu, false, ShellMenus.pageItems(Resources.pageEditActions)),
    new MenuGroup(Resources.pageAddressGroup, Resources.pageMenu, false, [MenuItem.ofCommand(Resources.pageAddressCommands[PageAddress.Page])]),
    new MenuGroup(Resources.pageInspectGroup, Resources.pageMenu, false, ShellMenus.pageItems([WebViewMenuAction.Inspect])),
    MenuGroup.dynamic(Resources.tabToolbarsGroup, Resources.tabMenu, false),
    new MenuGroup(Resources.tabCloseGroup, Resources.tabMenu, false, [
      MenuItem.ofCommand(Resources.closeTabCommand, {}, Resources.closeTabLabel),
      MenuItem.ofCommand(Resources.closeOtherTabsCommand, {}, Resources.closeOthersLabel),
      MenuItem.ofCommand(Resources.closeTabsToTheRightCommand, {}, Resources.closeToTheRightLabel),
      MenuItem.ofCommand(Resources.closeAllTabsCommand, {}, Resources.closeAllLabel)
    ]),
    MenuGroup.dynamic(Resources.tabSetChoicesGroup, Resources.tabSetChoicesMenu, false),
    MenuGroup.dynamic(Resources.tabDestinationsGroup, Resources.tabMoveToMenu, false),
    MenuGroup.dynamic(Resources.tabWindowsGroup, Resources.tabWindowsMenu, false),
    new MenuGroup(Resources.tabSplitGroup, Resources.tabSplitMenu, false,
      Object.values(PanelEdge).map(t => MenuItem.ofCommand(Resources.splitTabCommands[t], {}, Resources.splitLabels[t]))),
    new MenuGroup(Resources.tabDockGroup, Resources.tabDockMenu, false,
      Object.values(DockSide).map(t => MenuItem.ofCommand(Resources.dockTabCommands[t], {}, Resources.dockLabels[t]))),
    new MenuGroup(Resources.supportGroup, Resources.helpMenu, false, [MenuItem.ofCommand(Resources.openLogFolderCommand), MenuItem.ofCommand(Resources.copyDetailsCommand)]),
    new MenuGroup(Resources.settingsGroup, Resources.appMenu, false, [MenuItem.ofCommand(Resources.openSettingsCommand)]),
    new MenuGroup(Resources.commandLineGroup, Resources.appMenu, false, [MenuItem.ofCommand(Resources.installCommandCommand)])
  ];

  public static of(isMac: boolean): MenuDeclarations {
    const updates = new MenuGroup(Resources.updatesGroup, isMac ? Resources.appMenu : Resources.helpMenu, false, [MenuItem.ofCommand(Resources.checkForUpdatesCommand)]);
    return new MenuDeclarations(Resources.shellOwner, [...ShellMenus.PLACES, new MenuPlace(Resources.appMenu, ProductName.current, false)], isMac
      ? [updates, ShellMenus.FIELD_SPELLING, ShellMenus.FIELD_EDITING, ...ShellMenus.GROUPS]
      : [updates, ShellMenus.EDITING, ShellMenus.FIELD_SPELLING, ShellMenus.FIELD_EDITING, ...ShellMenus.GROUPS,
        new MenuGroup(Resources.quitGroup, Resources.fileMenu, false, [MenuItem.ofCommand(Resources.quitCommand)]),
        new MenuGroup(Resources.aboutGroup, Resources.helpMenu, false, [MenuItem.ofCommand(Resources.openAboutCommand)])]);
  }

  public static commandsHiddenBy(hidden: readonly string[], isMac: boolean): ReadonlySet<string> {
    const groups = ShellMenus.of(isMac).groups;
    const shown = new Set(ShellMenus.commandsOf(groups.filter(t => !hidden.includes(t.name))));
    return new Set(ShellMenus.commandsOf(groups.filter(t => hidden.includes(t.name))).filter(t => !shown.has(t)));
  }

  private static pageItems(actions: readonly WebViewMenuAction[]): readonly MenuItem[] {
    return [...Resources.pageActionCommands].filter(([action]) => actions.includes(action)).map(([, command]) => MenuItem.ofCommand(command));
  }

  private static commandsOf(groups: readonly MenuGroup[]): readonly string[] {
    return groups.flatMap(t => t.items).flatMap(t => Object.isNull(t.command) ? [] : [t.command]);
  }
}
