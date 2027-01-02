/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { DockSide } from "../../enums/dock-side.js";
import { ShellViews } from "../shell-views.js";
import type { Layout } from "./layout.js";
import type { LayoutGeometry } from "./layout-geometry.js";

export class TabListPlace {
  public readonly geometry: LayoutGeometry;
  public readonly foldedSide: DockSide | null;
  public readonly side: DockSide | null;
  public readonly isRowShared: boolean;

  public constructor(geometry: LayoutGeometry, layout: Layout, isPanel: boolean, hasToolbars: boolean) {
    const folded = layout.docks.find(t => t.root?.groups.some(u => u.has(ShellViews.tabsTab)) === true && geometry.isShown(t.side)
      && (geometry.isCollapsed(t.side) || geometry.isHiding(t.side) && !t.root.groups.some(u => ShellViews.tabsTab.equals(u.active))));
    const shown = geometry.frames.find(t => !Object.isNull(t.side) && ShellViews.tabsTab.equals(t.group.active));
    this.geometry = geometry;
    this.foldedSide = isPanel ? folded?.side ?? null : null;
    this.side = this.foldedSide ?? (isPanel ? shown?.side ?? null : null);
    this.isRowShared = !Object.isNull(this.side) && !hasToolbars;
  }
}
