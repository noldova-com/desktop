/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { MenuItemConstructorOptions } from "electron";

import "@noldova/context.core";
import type { KeyChord } from "@noldova/desktop.protocol";

import { MenuBarRowType } from "../enums/menu-bar-row-type.js";
import { MenuCheck } from "../enums/menu-check.js";
import type { MenuBar } from "../models/menu-bar.js";
import type { MenuBarMenu } from "../models/menu-bar-menu.js";
import type { MenuBarRow } from "../models/menu-bar-row.js";
import type { MenuBarUndo } from "../models/menu-bar-undo.js";
import { Resources } from "../resources.js";

export class MenuBarTemplate {
  private static readonly SEPARATOR: MenuItemConstructorOptions = { type: Resources.separatorMenuType };
  private static readonly NATIVE_UNDO: MenuItemConstructorOptions = { role: Resources.undoRole };
  private static readonly EDIT_ITEMS: readonly MenuItemConstructorOptions[] = [
    { role: Resources.redoRole }, MenuBarTemplate.SEPARATOR, { role: Resources.cutRole }, { role: Resources.copyRole }, { role: Resources.pasteRole }, { role: Resources.pasteAndMatchStyleRole },
    { role: Resources.deleteRole }, { role: Resources.selectAllRole }, MenuBarTemplate.SEPARATOR, { label: Resources.speechLabel, submenu: [{ role: Resources.startSpeakingRole }, { role: Resources.stopSpeakingRole }] }
  ];
  private static readonly APP_ITEMS: readonly MenuItemConstructorOptions[] = [
    { role: Resources.servicesRole }, MenuBarTemplate.SEPARATOR, { role: Resources.hideRole }, { role: Resources.hideOthersRole }, { role: Resources.unhideRole }, MenuBarTemplate.SEPARATOR, { role: Resources.quitRole }
  ];
  private static readonly WINDOW_ITEMS: readonly MenuItemConstructorOptions[] = [
    { role: Resources.minimizeRole }, { role: Resources.zoomRole }, MenuBarTemplate.SEPARATOR, { role: Resources.closeRole, label: Resources.closeWindowLabel, accelerator: Resources.closeWindowAccelerator },
    MenuBarTemplate.SEPARATOR, { role: Resources.frontRole }
  ];

  public static build(bar: MenuBar, run: (id: string, command: string | null) => void, openAbout: () => void): MenuItemConstructorOptions[] {
    const app = bar.menus.find(t => t.place === Resources.appMenu)?.rows.map(t => MenuBarTemplate.itemOf(t, run)) ?? [];
    const undo = Object.isNull(bar.undo) ? MenuBarTemplate.NATIVE_UNDO : MenuBarTemplate.undoOf(bar.undo, run);
    const others = bar.menus.filter(t => t.place !== Resources.appMenu);
    return [MenuBarTemplate.appMenu(app, openAbout), ...others.flatMap(t => MenuBarTemplate.menuOf(t, run, undo))];
  }

  public static standard(openAbout: () => void): MenuItemConstructorOptions[] {
    const edit = MenuBarTemplate.editMenu(Resources.editTitle, [], MenuBarTemplate.NATIVE_UNDO);
    return [MenuBarTemplate.appMenu([], openAbout), edit, MenuBarTemplate.windowMenu(Resources.windowTitle, [])];
  }

  private static appMenu(rows: readonly MenuItemConstructorOptions[], openAbout: () => void): MenuItemConstructorOptions {
    const about: MenuItemConstructorOptions = { label: Resources.aboutTitle, click: () => openAbout() };
    return { label: Resources.applicationName, submenu: [about, MenuBarTemplate.SEPARATOR, ...MenuBarTemplate.before(rows, MenuBarTemplate.APP_ITEMS)] };
  }

  private static editMenu(title: string, rows: readonly MenuItemConstructorOptions[], undo: MenuItemConstructorOptions): MenuItemConstructorOptions {
    return { label: title, submenu: MenuBarTemplate.after([undo, ...MenuBarTemplate.EDIT_ITEMS], rows) };
  }

  private static undoOf(undo: MenuBarUndo, run: (id: string, command: string | null) => void): MenuItemConstructorOptions {
    return { id: undo.id, label: Resources.undoLabel, enabled: undo.isEnabled, accelerator: Resources.undoAccelerator, click: () => run(undo.id, null) };
  }

  private static windowMenu(title: string, rows: readonly MenuItemConstructorOptions[]): MenuItemConstructorOptions {
    return { label: title, role: Resources.windowRole, submenu: MenuBarTemplate.after(MenuBarTemplate.WINDOW_ITEMS, rows) };
  }

  private static menuOf(menu: MenuBarMenu, run: (id: string, command: string | null) => void, undo: MenuItemConstructorOptions): MenuItemConstructorOptions[] {
    const rows = menu.rows.map(t => MenuBarTemplate.itemOf(t, run));
    if (menu.place === Resources.editMenu)
      return [MenuBarTemplate.editMenu(menu.title, rows, undo)];
    if (menu.place === Resources.windowMenu)
      return [MenuBarTemplate.windowMenu(menu.title, rows)];
    if (rows.length === 0)
      return [];
    return [{ label: menu.title, submenu: rows, ...menu.place === Resources.helpMenu ? { role: Resources.helpRole } : {} }];
  }

  private static before(rows: readonly MenuItemConstructorOptions[], native: readonly MenuItemConstructorOptions[]): MenuItemConstructorOptions[] {
    return rows.length === 0 ? [...native] : [...rows, MenuBarTemplate.SEPARATOR, ...native];
  }

  private static after(native: readonly MenuItemConstructorOptions[], rows: readonly MenuItemConstructorOptions[]): MenuItemConstructorOptions[] {
    return rows.length === 0 ? [...native] : [...native, MenuBarTemplate.SEPARATOR, ...rows];
  }

  private static itemOf(row: MenuBarRow, run: (id: string, command: string | null) => void): MenuItemConstructorOptions {
    if (row.type === MenuBarRowType.Separator)
      return MenuBarTemplate.SEPARATOR;
    if (row.type === MenuBarRowType.Note)
      return { label: row.label, enabled: false };
    if (row.type === MenuBarRowType.Submenu)
      return { label: row.label, submenu: row.rows.map(t => MenuBarTemplate.itemOf(t, run)) };
    const id = String(row.id);
    return {
      id,
      label: row.label,
      enabled: row.isEnabled,
      type: row.check === MenuCheck.Checkbox ? Resources.checkboxMenuType : row.check === MenuCheck.Radio ? Resources.radioMenuType : Resources.normalMenuType,
      checked: row.isChecked,
      ...Object.isNull(row.key) ? {} : { accelerator: MenuBarTemplate.acceleratorOf(row.key), registerAccelerator: false },
      click: () => run(id, row.command)
    };
  }

  private static acceleratorOf(key: KeyChord): string {
    const modifiers = [[key.hasCtrl, Resources.controlKey], [key.hasAlt, Resources.altKey], [key.hasShift, Resources.shiftKey], [key.hasMod, Resources.commandKey]] as const;
    return [...modifiers.filter(t => t[0]).map(t => t[1]), key.key.label(false)].join(Resources.acceleratorSeparator);
  }
}
