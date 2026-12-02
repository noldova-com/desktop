/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class MenuKeysFixture {
  public static focusedLabel(): string | undefined {
    return document.activeElement?.querySelector(".nol-menu-item-label")?.textContent?.trim();
  }

  public static press(key: string, keyCode: number): void {
    document.activeElement?.dispatchEvent(new KeyboardEvent("keydown", { key, keyCode, bubbles: true, cancelable: true }));
  }
}
