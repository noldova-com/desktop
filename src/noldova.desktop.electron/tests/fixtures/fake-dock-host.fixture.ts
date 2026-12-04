/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IDockHost } from "@noldova/desktop.electron";

export class FakeDockHost implements IDockHost {
  public readonly icons: string[] = [];
  public readonly menus: unknown[] = [];
  public readonly visibility: string[] = [];

  public setIcon(iconPath: string): void {
    this.icons.push(iconPath);
  }

  public setMenu(menu: unknown): void {
    this.menus.push(menu);
  }

  public hide(): void {
    this.visibility.push("hide");
  }

  public show(): Promise<void> {
    this.visibility.push("show");
    return Promise.resolve();
  }
}
