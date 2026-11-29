/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { ErrorHandler, Injectable, type Signal, type WritableSignal, computed, inject, signal } from "@angular/core";

import "@noldova/context.core";
import type { JsonObject } from "@noldova/context.json";

import { MenuCheck } from "../enums/menu-check.js";
import { BuildTokens } from "../models/build-tokens.js";
import { CommandRow } from "../models/command-row.js";
import type { MenuDeclarations } from "../models/menu-declarations.js";
import type { MenuGroup } from "../models/menu-group.js";
import type { MenuItem } from "../models/menu-item.js";
import type { MenuPlace } from "../models/menu-place.js";
import { MenuSection } from "../models/menu-section.js";
import { SubmenuRow } from "../models/submenu-row.js";
import { ShellMenus } from "../models/shell-menus.js";
import { CommandService } from "./command.service.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";

@Injectable({ providedIn: "root" })
export class MenuService {
  private readonly commands: CommandService = inject(CommandService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly declarations: readonly MenuDeclarations[] = inject(BuildTokens.menus);
  private readonly activeValue: WritableSignal<readonly string[]> = signal([]);
  private readonly providers: WritableSignal<ReadonlyMap<string, (context: JsonObject) => readonly MenuItem[]>> = signal(new Map());
  private readonly shell: MenuDeclarations = ShellMenus.of(inject(PreloadBridgeService).isMac);

  public readonly active: Signal<readonly MenuDeclarations[]> = computed(() => [
    this.shell,
    ...this.activeValue().flatMap(t => this.declarations.filter(u => u.moduleId === t))
  ]);

  public setActiveModules(moduleIds: readonly string[]): void {
    this.activeValue.set([...moduleIds]);
  }

  public declaresDynamicGroup(moduleId: string, group: string): boolean {
    return this.declarations.some(t => t.moduleId === moduleId && t.groups.some(u => u.name === group && u.isDynamic));
  }

  public provideGroup(group: string, provider: (context: JsonObject) => readonly MenuItem[]): () => void {
    this.providers.update(t => new Map([...t, [group, provider]]));
    return () => this.providers.update(t => t.get(group) === provider ? new Map([...t].filter(u => u[0] !== group)) : t);
  }

  public findPlace(name: string): MenuPlace | null {
    return this.active().flatMap(t => t.places).find(t => t.name === name) ?? null;
  }

  public resolve(place: string, context: JsonObject = {}): readonly MenuSection[] {
    return this.resolveIn(place, context, new Set());
  }

  private resolveIn(place: string, context: JsonObject, outer: ReadonlySet<string>): readonly MenuSection[] {
    const opened = new Set([...outer, place]);
    return this.active()
      .flatMap(t => t.groups)
      .filter(t => t.place === place)
      .map(t => new MenuSection(t.name, this.itemsOf(t, context).flatMap(u => this.resolveItem(t, u, context, opened))))
      .filter(t => t.rows.length > 0);
  }

  private itemsOf(group: MenuGroup, context: JsonObject): readonly MenuItem[] {
    if (!group.isDynamic)
      return group.items;
    try {
      return this.providers().get(group.name)?.(context) ?? [];
    }
    catch (error) {
      this.errors.handleError(error);
      return [];
    }
  }

  private resolveItem(group: MenuGroup, item: MenuItem, context: JsonObject, opened: ReadonlySet<string>): readonly (CommandRow | SubmenuRow)[] {
    if (!Object.isNull(item.submenu)) {
      const place = this.findPlace(item.submenu);
      return Object.isNull(place) || opened.has(place.name) || this.resolveIn(place.name, context, opened).length === 0 ? [] : [new SubmenuRow(place.name, place.title, place.icon, context)];
    }
    if (!Object.isNull(item.choice))
      return this.resolveChoice(item.choice, context, opened);
    const name = String(item.command);
    const commandArguments = { ...context, ...item.commandArguments };
    const command = this.commands.commands().find(t => t.name === name);
    if (Object.isUndefined(command))
      return [new CommandRow(name, commandArguments, item.label ?? name, item.icon, null, false, MenuCheck.None, false)];
    if (!this.commands.isApplicable(name, commandArguments))
      return [];
    const check = Object.isNull(command.isChecked) ? MenuCheck.None : group.isExclusive ? MenuCheck.Radio : MenuCheck.Checkbox;
    return [new CommandRow(name, commandArguments, item.label ?? command.title, item.icon ?? command.icon, this.commands.keyLabel(name), this.commands.isEnabled(name, commandArguments), check,
      this.commands.isChecked(name, commandArguments))];
  }

  private resolveChoice(placeName: string, context: JsonObject, opened: ReadonlySet<string>): readonly SubmenuRow[] {
    const place = this.findPlace(placeName);
    const rows = Object.isNull(place) || opened.has(place.name) ? [] : this.resolveIn(place.name, context, opened).flatMap(t => t.rows);
    if (Object.isNull(place) || rows.length === 0)
      return [];
    const checked = rows.find(t => !t.isSubmenu && t.isChecked);
    return [new SubmenuRow(place.name, checked?.title ?? place.title, checked?.icon ?? place.icon, context)];
  }
}
