/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { TestBed } from "@angular/core/testing";

import type { DockSide } from "../../src/app/enums/dock-side";
import { ViewTab } from "../../src/app/models/layout/view-tab";
import { CommandService } from "../../src/app/services/command.service";
import type { LayoutService } from "../../src/app/services/layout.service";

export class EmptyDockFixture {
  private readonly layout: LayoutService;
  private readonly commands: CommandService = TestBed.inject(CommandService);

  public constructor(layout: LayoutService) {
    this.layout = layout;
  }

  public static viewOf(side: DockSide, name: string): ViewTab {
    return new ViewTab(`${side.toLowerCase()}.${name}`);
  }

  public shownIn(side: DockSide): readonly string[] {
    return this.layout.available().dock(side).root?.groups.flatMap(t => t.tabs.map(u => u.name)) ?? [];
  }

  public closeAll(side: DockSide, names: readonly string[]): void {
    for (const name of names)
      this.layout.close(EmptyDockFixture.viewOf(side, name));
  }

  public stateOf(side: DockSide): readonly boolean[] {
    const command = EmptyDockFixture.commandOf(side);
    return [this.commands.isAvailable(command, null), this.commands.isChecked(command)];
  }

  public async toggleAsync(side: DockSide): Promise<void> {
    await this.commands.runAsync(EmptyDockFixture.commandOf(side), null);
    TestBed.tick();
  }

  private static commandOf(side: DockSide): string {
    return `desktop.toggle${side}Dock`;
  }
}
