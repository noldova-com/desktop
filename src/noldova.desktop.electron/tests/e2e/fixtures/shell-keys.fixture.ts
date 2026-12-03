/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Locator, Page } from "@playwright/test";

import { DockKey } from "./dock-key.ts";

export class ShellKeysFixture {
  public static readonly isMac: boolean = process.platform === "darwin";
  public static readonly left: DockKey = new DockKey("ControlOrMeta+KeyB", "Left");
  public static readonly bottom: DockKey = new DockKey("ControlOrMeta+KeyJ", "Bottom");
  public static readonly right: DockKey = new DockKey("ControlOrMeta+Alt+KeyB", "Right");

  public static note(window: Page, id: number): Locator {
    return window.locator(`nol-tab[data-tab-key="document/notes.note/${id}"]`);
  }

  public static tag(window: Page, id: number): Locator {
    return window.locator(`[data-tab-content="document/notes.note/${id}"]`).getByRole("textbox", { name: "Tag" });
  }

  public static commandKey(window: Page, name: string): Locator {
    return window.locator(`.nol-search-pane [data-item="desktop.commands/${name}"] .nol-quick-input-key`);
  }

  public static isCollapsedAsync(window: Page, side: string): Promise<boolean> {
    return window.locator(`nol-dock[data-side=${side}]`).evaluate(t => t.classList.contains("nol-dock-collapsed"));
  }
}
