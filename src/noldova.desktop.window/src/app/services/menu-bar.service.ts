/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Injectable, type Signal, computed, inject } from "@angular/core";

import type { JsonObject, JsonValue } from "@noldova/context.json";
import { EditAction } from "@noldova/desktop.protocol";

import type { CommandRow } from "../models/command-row.js";
import type { MenuPlace } from "../models/menu-place.js";
import { MenuSearchRow } from "../models/menu-search-row.js";
import { CommandService } from "./command.service.js";
import { MenuService } from "./menu.service.js";
import { PersonPressService } from "./person-press.service.js";
import { UndoService } from "./undo.service.js";
import { Resources } from "../../resources.js";

@Injectable({ providedIn: "root" })
export class MenuBarService {
  private static readonly LEADING: readonly string[] = [Resources.fileMenu, Resources.editMenu, Resources.viewMenu];
  private static readonly TRAILING: readonly string[] = [Resources.windowMenu, Resources.helpMenu];

  private readonly menus: MenuService = inject(MenuService);
  private readonly commands: CommandService = inject(CommandService);
  private readonly presses: PersonPressService = inject(PersonPressService);
  private readonly undo: UndoService = inject(UndoService);
  private opener: ((event: KeyboardEvent) => boolean) | null = null;

  public readonly places: Signal<readonly MenuPlace[]> = computed(() => {
    const places = this.menus.active().flatMap(t => t.places).filter(t => t.isMenuBar);
    const named = (names: readonly string[]): readonly MenuPlace[] => names.flatMap(t => places.filter(u => u.name === t));
    const shell = [...MenuBarService.LEADING, ...MenuBarService.TRAILING];
    return [...named(MenuBarService.LEADING), ...places.filter(t => !shell.includes(t.name)), ...named(MenuBarService.TRAILING)];
  });

  public readonly shownPlaces: Signal<readonly MenuPlace[]> = computed(() => this.places().filter(t => this.menus.resolve(t.name).length > 0));

  public readonly accessKeys: Signal<ReadonlyMap<string, string>> = computed(() => {
    const shown = this.shownPlaces();
    const keys = new Map<string, string>();
    for (const place of shown)
      if (!Object.isNull(place.accessKey) && !keys.has(place.accessKey))
        keys.set(place.accessKey, place.name);
    const named = new Set(keys.values());
    for (const place of shown.filter(t => !named.has(t.name))) {
      const free = [...place.title.toLocaleLowerCase()].find(t => Resources.accessKeyCharacter.test(t) && !keys.has(t));
      if (!Object.isUndefined(free))
        keys.set(free, place.name);
    }
    return keys;
  });

  public readonly tree: Signal<JsonObject> = computed(() => ({
    [Resources.menusField]: [...this.menus.active().flatMap(t => t.places).filter(t => t.name === Resources.appMenu), ...this.places()].map(t => ({ [Resources.placeField]: t.name, [Resources.titleField]: t.title, [Resources.rowsField]: this.rowsOf([t.name]) })),
    [Resources.undoField]: this.undo.takesUndo() ? { [Resources.idField]: Resources.undoRowId, [Resources.enabledField]: this.undo.canUndo() } : null
  }));

  public readonly searchRows: Signal<readonly MenuSearchRow[]> = computed(() => this.places().flatMap(t => this.searchRowsOf([t.name], [t.title])));

  public setOpener(open: (event: KeyboardEvent) => boolean): () => void {
    this.opener = open;
    return () => {
      if (this.opener === open)
        this.opener = null;
    };
  }

  public openByKey(event: KeyboardEvent): boolean {
    return this.opener?.(event) ?? false;
  }

  public run(id: string): void {
    if (id === Resources.undoRowId) {
      this.commands.run(Resources.editCommands[EditAction.Undo]);
      return;
    }
    const row = this.find(id.split(Resources.menuRowPathSeparator));
    if (!Object.isNull(row) && row.isEnabled && !this.commands.isHeldByDialog(row.command)) {
      this.presses.note(row.owner);
      this.commands.run(row.command, row.commandArguments);
    }
  }

  private acceleratorOf(command: string): string | null {
    const key = this.commands.shortcuts().keyOf(command);
    return Object.isNull(key) || !Object.isNull(key.second) ? null : key.text;
  }

  private rowsOf(path: readonly string[]): JsonValue[] {
    return this.menus.resolve(String(path.at(-1))).flatMap((section, index) => [
      ...index === 0 ? [] : [{ [Resources.typeField]: Resources.separatorRowType }],
      ...section.entries.map(row => {
        if (row.isNote)
          return { [Resources.typeField]: Resources.noteRowType, [Resources.labelField]: row.text };
        const rowPath = [...path, section.group, String(section.rows.indexOf(row))];
        return row.isSubmenu
          ? { [Resources.typeField]: Resources.submenuRowType, [Resources.labelField]: row.title, [Resources.rowsField]: this.rowsOf([...rowPath, row.place]) }
          : {
            [Resources.typeField]: Resources.commandRowType,
            [Resources.idField]: rowPath.join(Resources.menuRowPathSeparator),
            [Resources.commandField]: row.command,
            [Resources.labelField]: row.title,
            [Resources.keyField]: this.acceleratorOf(row.command),
            [Resources.enabledField]: row.isEnabled,
            [Resources.checkField]: row.check,
            [Resources.checkedField]: row.isChecked
          };
      })
    ]);
  }

  private searchRowsOf(path: readonly string[], titles: readonly string[]): readonly MenuSearchRow[] {
    return this.menus.resolve(String(path.at(-1))).flatMap(section => section.rows.flatMap((row, position) => {
      const rowPath = [...path, section.group, String(position)];
      if (row.isSubmenu)
        return this.searchRowsOf([...rowPath, row.place], [...titles, row.title]);
      return row.isEnabled && Object.keys(row.commandArguments).length > 0
        ? [new MenuSearchRow(rowPath.join(Resources.menuRowPathSeparator), row.title, row.icon, titles.join(Resources.menuTitleSeparator))]
        : [];
    }));
  }

  private find(path: readonly string[]): CommandRow | null {
    let place = String(path[0]);
    for (let index = 1; index + 1 < path.length; index += Resources.menuPathStride) {
      const row = this.menus.resolve(place).find(t => t.group === path[index])?.rows[Number(path[index + 1])];
      if (Object.isUndefined(row))
        return null;
      if (index + 2 === path.length)
        return row.isSubmenu ? null : row;
      if (!row.isSubmenu || row.place !== path[index + 2])
        return null;
      place = row.place;
    }
    return null;
  }
}
