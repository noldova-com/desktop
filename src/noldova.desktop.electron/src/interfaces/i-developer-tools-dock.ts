/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IDeveloperToolsDock {
  readonly closeButton?: { setVisible(isVisible: boolean): void };
  canDock(): boolean;
  dockSide(): string;
  setDockSide(side: string): void;
}
