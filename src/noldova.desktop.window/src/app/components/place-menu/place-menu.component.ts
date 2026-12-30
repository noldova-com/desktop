/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Component, ErrorHandler, type Signal, type TemplateRef, computed, inject, input, viewChild } from "@angular/core";

import { MenuComponent, MenuItemComponent, MenuNoteComponent, MenuSeparatorComponent, MenuTriggerDirective } from "@noldova/ui.components.angular";
import type { JsonObject } from "@noldova/context.json";

import { MenuCheck } from "../../enums/menu-check.js";
import type { CommandRow } from "../../models/command-row.js";
import type { MenuSection } from "../../models/menu-section.js";
import { CommandService } from "../../services/command.service.js";
import { MenuService } from "../../services/menu.service.js";
import { Resources } from "../../../resources.js";

@Component({
  selector: "nol-place-menu",
  imports: [MenuComponent, MenuItemComponent, MenuNoteComponent, MenuSeparatorComponent, MenuTriggerDirective],
  templateUrl: "./place-menu.component.html",
  styleUrl: "./place-menu.component.css"
})
export class PlaceMenuComponent {
  private readonly menus: MenuService = inject(MenuService);
  private readonly commands: CommandService = inject(CommandService);
  private readonly errors: ErrorHandler = inject(ErrorHandler);

  protected readonly menuCheck: typeof MenuCheck = MenuCheck;
  protected readonly sections: Signal<readonly MenuSection[]> = computed(() => this.rows() ?? this.menus.resolve(this.place(), this.context(), this.owner()));

  public readonly place = input<string>(Resources.noPlace);
  public readonly rows = input<readonly MenuSection[] | null>(null);
  public readonly context = input<JsonObject>({});
  public readonly owner = input<string | null>(null);
  public readonly pressedArguments = input<((shown: JsonObject) => JsonObject) | null>(null);
  public readonly runPressed = input<((run: () => void) => void) | null>(null);
  public readonly menu: Signal<TemplateRef<unknown>> = viewChild.required<TemplateRef<unknown>>("placeMenu");

  protected run(row: CommandRow): void {
    const commandArguments = { ...row.commandArguments, ...this.pressedArguments()?.(row.commandArguments) };
    const run = (): void => void this.commands.runAsync(row.command, commandArguments).catch((error: unknown) => this.errors.handleError(error));
    const runPressed = this.runPressed();
    if (Object.isNull(runPressed))
      run();
    else
      runPressed(run);
  }
}
