/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { TestBed } from "@angular/core/testing";

import type { Tab } from "../../src/app/models/layout/tab";
import type { LayoutService } from "../../src/app/services/layout.service";
import { ShellCommandsService } from "../../src/app/services/shell-commands.service";

export class ClosingDocumentsFixture {
  public static async closeAsync(layout: LayoutService, tabs: readonly Tab[]): Promise<number> {
    const close = TestBed.inject(ShellCommandsService).commands.find(t => t.name === "desktop.closeTab");
    if (Object.isUndefined(close))
      throw new Error("No desktop.closeTab command.");
    for (const tab of tabs) {
      await close.runAsync({ tab: tab.key });
      TestBed.tick();
    }
    return layout.layout().documents.tabs.length;
  }
}
