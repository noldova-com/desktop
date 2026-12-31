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
import { MenuGroupOrder } from "../models/menu-group-order.js";
import { MenuSection } from "../models/menu-section.js";
import { NoteRow } from "../models/note-row.js";
import { SubmenuRow } from "../models/submenu-row.js";
import { ShellMenus } from "../models/shell-menus.js";
import { CommandService } from "./command.service.js";
import { PreloadBridgeService } from "./preload-bridge.service.js";
import { UnknownIconsService } from "./unknown-icons.service.js";
import { Resources } from "../../resources.js";

@Injectable({ providedIn: "root" })
export class MenuService {
  private readonly commands: CommandService = inject(CommandService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);
  private readonly icons: UnknownIconsService = inject(UnknownIconsService);
  private readonly declarations: readonly MenuDeclarations[] = inject(BuildTokens.menus);
  private readonly hidden: readonly string[] = inject(BuildTokens.hiddenMenuGroups);
  private readonly activeValue: WritableSignal<readonly string[]> = signal([]);
  private readonly providers: WritableSignal<ReadonlyMap<string, (context: JsonObject) => readonly MenuItem[]>> = signal(new Map());
  private readonly counts: WritableSignal<ReadonlyMap<string, (context: JsonObject) => string | null>> = signal(new Map());
  private readonly shell: MenuDeclarations = ShellMenus.of(inject(PreloadBridgeService).isMac);

  public readonly active: Signal<readonly MenuDeclarations[]> = computed(() => [
    this.shell,
    ...this.activeValue().flatMap(t => this.declarations.filter(u => u.moduleId === t))
  ]);

  public setActiveModules(moduleIds: readonly string[]): void {
    this.activeValue.set([...moduleIds]);
    for (const declaration of this.declarations.filter(t => moduleIds.includes(t.moduleId)))
      for (const place of declaration.places)
        this.icons.note(declaration.moduleId, place.icon);
  }

  public declaresDynamicGroup(moduleId: string, group: string): boolean {
    return this.declarations.some(t => t.moduleId === moduleId && t.groups.some(u => u.name === group && u.isDynamic));
  }

  public declaresPlace(moduleId: string, place: string): boolean {
    return this.declarations.some(t => t.moduleId === moduleId && t.places.some(u => u.name === place));
  }

  public provideCount(place: string, provider: (context: JsonObject) => string | null): () => void {
    this.counts.update(t => new Map([...t, [place, provider]]));
    return () => this.counts.update(t => t.get(place) === provider ? new Map([...t].filter(u => u[0] !== place)) : t);
  }

  public provideGroup(group: string, provider: (context: JsonObject) => readonly MenuItem[]): () => void {
    this.providers.update(t => new Map([...t, [group, provider]]));
    return () => this.providers.update(t => t.get(group) === provider ? new Map([...t].filter(u => u[0] !== group)) : t);
  }

  public findPlace(name: string, owner: string | null = null): MenuPlace | null {
    return this.declarationsFor(owner).flatMap(t => t.places).find(t => t.name === name) ?? null;
  }

  public resolve(place: string, context: JsonObject = {}, owner: string | null = null): readonly MenuSection[] {
    const groups = MenuGroupOrder.of(this.declarationsFor(owner).flatMap(t => t.groups).filter(t => t.place === place));
    const sections = groups.filter(t => !this.hidden.includes(t.name))
      .map(t => new MenuSection(t.name, this.itemsOf(t, context).flatMap(u => this.resolveItem(t, u, context, owner))))
      .filter(t => t.entries.length > 0);
    return MenuSection.join(sections, place === Resources.pageMenu ? MenuGroupOrder.partsOf(groups) : Resources.joinedMenuGroups);
  }

  private declarationsFor(owner: string | null): readonly MenuDeclarations[] {
    return Object.isNull(owner) ? this.active() : this.active().filter(t => t === this.shell || t.moduleId === owner);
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

  private resolveItem(group: MenuGroup, item: MenuItem, context: JsonObject, owner: string | null): readonly (CommandRow | SubmenuRow | NoteRow)[] {
    if (!Object.isNull(item.note))
      return [new NoteRow(item.note)];
    if (!Object.isNull(item.submenu)) {
      const place = this.findPlace(item.submenu, owner);
      return Object.isNull(place) || this.resolve(place.name, context, owner).length === 0 ? [] : [new SubmenuRow(place.name, place.title, place.icon, context, this.countOf(place.name, context))];
    }
    if (!Object.isNull(item.choice))
      return this.resolveChoice(item.choice, context, owner);
    const name = String(item.command);
    const commandArguments = { ...context, ...item.commandArguments };
    const command = this.commands.commands().find(t => t.name === name);
    if (Object.isUndefined(command) || !this.commands.isApplicable(name, commandArguments))
      return [];
    const check = Object.isNull(command.isChecked) ? MenuCheck.None : group.isExclusive ? MenuCheck.Radio : MenuCheck.Checkbox;
    return [new CommandRow(name, commandArguments, item.label ?? command.title, item.icon ?? command.icon, this.commands.keyLabel(name), this.commands.isEnabled(name, commandArguments), check,
      this.commands.isChecked(name, commandArguments), item.count, group.name.slice(0, group.name.indexOf(Resources.contributionSeparator)))];
  }

  private resolveChoice(placeName: string, context: JsonObject, owner: string | null): readonly SubmenuRow[] {
    const place = this.findPlace(placeName, owner);
    const sections = Object.isNull(place) ? [] : this.resolve(place.name, context, owner);
    if (Object.isNull(place) || sections.length === 0)
      return [];
    const checked = sections.flatMap(t => t.rows).find(t => !t.isSubmenu && t.isChecked);
    return [new SubmenuRow(place.name, checked?.title ?? place.title, checked?.icon ?? place.icon, context, this.countOf(place.name, context))];
  }

  private countOf(place: string, context: JsonObject): string | null {
    try {
      return this.counts().get(place)?.(context) ?? null;
    }
    catch (error) {
      this.errors.handleError(error);
      return null;
    }
  }
}
