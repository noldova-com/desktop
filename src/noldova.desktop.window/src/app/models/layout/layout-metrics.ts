/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../../../resources.js";
import { DockSide } from "../../enums/dock-side.js";
import { SplitAxis } from "../../enums/split-axis.js";

export class LayoutMetrics {
  public static readonly none: LayoutMetrics = new LayoutMetrics(0, 0, 0, 0, 0, 0,
    { [SplitAxis.Horizontal]: 0, [SplitAxis.Vertical]: 0 }, { [DockSide.Left]: 0, [DockSide.Right]: 0, [DockSide.Bottom]: 0 });

  public readonly gap: number;
  public readonly dockGap: number;
  public readonly margin: number;
  public readonly dockMinimum: number;
  public readonly strip: number;
  public readonly documentMinimum: number;
  public readonly groupMinimums: Readonly<Record<SplitAxis, number>>;
  public readonly dockSizes: Readonly<Record<DockSide, number>>;
  public readonly rowGrowth: number;

  public constructor(gap: number, dockGap: number, margin: number, dockMinimum: number, strip: number, documentMinimum: number,
    groupMinimums: Readonly<Record<SplitAxis, number>>, dockSizes: Readonly<Record<DockSide, number>>, rowGrowth: number = 0) {
    this.gap = gap;
    this.dockGap = dockGap;
    this.margin = margin;
    this.dockMinimum = dockMinimum;
    this.strip = strip;
    this.documentMinimum = documentMinimum;
    this.groupMinimums = groupMinimums;
    this.dockSizes = dockSizes;
    this.rowGrowth = rowGrowth;
  }

  public static measure(probe: HTMLElement, rootSize: number, isEdgeToEdge: boolean): LayoutMetrics {
    const lengthOf = (value: string): number => {
      probe.style.width = value;
      return probe.getBoundingClientRect().width / rootSize;
    };
    const read = (name: string): number => lengthOf(Resources.formatLookValue(name));
    const row = getComputedStyle(probe.ownerDocument.documentElement).getPropertyValue(Resources.windowRowHeightProperty);
    const minimums = Resources.groupMinimumLooks;
    const sizes = Resources.dockSizeLooks;
    const gap = read(Resources.panelGapLook);
    return new LayoutMetrics(gap, isEdgeToEdge ? 0 : gap, isEdgeToEdge ? 0 : read(Resources.panelMarginLook), read(Resources.dockMinimumLook),
      read(Resources.dockStripLook), read(Resources.documentMinimumLook),
      { [SplitAxis.Horizontal]: read(minimums[SplitAxis.Horizontal]), [SplitAxis.Vertical]: read(minimums[SplitAxis.Vertical]) },
      { [DockSide.Left]: read(sizes[DockSide.Left]), [DockSide.Right]: read(sizes[DockSide.Right]), [DockSide.Bottom]: read(sizes[DockSide.Bottom]) },
      String.isNullOrWhitespace(row) ? 0 : Resources.sharedWindowRowRem - lengthOf(row));
  }
}
