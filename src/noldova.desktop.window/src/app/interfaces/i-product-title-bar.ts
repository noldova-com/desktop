/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export interface IProductTitleBar {
  readonly name: string | null;
  readonly icon: string | null;
  readonly documentTabs: boolean;
  readonly tabStyle?: "panel" | "browser";
  readonly panelActions?: boolean;
  readonly leftDock?: boolean;
  readonly navigation?: boolean;
}
