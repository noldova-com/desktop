/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IDockHost {
  setIcon(iconPath: string): void;
  hide(): void;
  show(): Promise<void>;
  setMenu(menu: unknown): void;
}
