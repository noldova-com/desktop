/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { DefaultTheme, ThemeMode, Typography } from "@noldova/ui.components.angular";

import { DockSide } from "../../../../src/app/enums/dock-side";
import { SplitAxis } from "../../../../src/app/enums/split-axis";
import { LayoutMetrics } from "../../../../src/app/models/layout/layout-metrics";
import { AppearanceFixture, FixtureTheme } from "@noldova/ui.components.angular/testing";

describe("LayoutMetrics", () => {
  let probe: HTMLElement;

  beforeEach(() => {
    probe = document.createElement("div");
    document.body.append(probe);
  });

  afterEach(() => {
    probe.remove();
    AppearanceFixture.reset();
  });

  function valuesOf(metrics: LayoutMetrics): readonly number[] {
    const values = [metrics.gap, metrics.dockGap, metrics.margin, metrics.dockMinimum, metrics.strip, metrics.documentMinimum, metrics.groupMinimums[SplitAxis.Horizontal],
      metrics.groupMinimums[SplitAxis.Vertical], metrics.dockSizes[DockSide.Left], metrics.dockSizes[DockSide.Right], metrics.dockSizes[DockSide.Bottom]];
    return values.map(t => Math.round(t * 64) / 64);
  }

  function measure(panelSize: number, isEdgeToEdge: boolean = false): readonly number[] {
    return valuesOf(LayoutMetrics.measure(probe, new Typography(panelSize).rootSize, isEdgeToEdge));
  }

  it("holds the gap, the docks' gap, the margin, the minimums, the strip and the dock sizes, and measures nothing by default", () => {
    const metrics = new LayoutMetrics(1, 2, 3, 4, 5, 6, { [SplitAxis.Horizontal]: 7, [SplitAxis.Vertical]: 8 }, { [DockSide.Left]: 9, [DockSide.Right]: 10, [DockSide.Bottom]: 11 });

    expect(valuesOf(metrics)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(valuesOf(LayoutMetrics.none)).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  });

  it("measures the painted looks in rem, the default theme's and another theme's, at every panel size", () => {
    AppearanceFixture.apply(DefaultTheme.theme, ThemeMode.Light, 13);
    const standard = measure(13);
    AppearanceFixture.apply(DefaultTheme.theme, ThemeMode.Dark, 18);
    const larger = measure(18);
    AppearanceFixture.apply(FixtureTheme.theme, ThemeMode.Light, 13);
    const fixture = measure(13);

    expect(standard).toEqual([0.25, 0.25, 0.25, 10, 2.75, 13.75, 10, 6.25, 26, 25, 12.5]);
    expect(larger).toEqual(standard);
    expect(fixture).toEqual([0.375, 0.375, 0.375, 8, 3, 11, 8.5, 5, 20, 18, 12]);
  });

  it("measures how much higher the window row is while the panels and pages reach into it, at every panel size, and nothing where no row is painted", () => {
    const unpainted = LayoutMetrics.measure(probe, new Typography(13).rootSize, true).rowGrowth;
    const growths = [13, 18].map(t => {
      AppearanceFixture.apply(DefaultTheme.theme, ThemeMode.Light, t);
      return LayoutMetrics.measure(probe, new Typography(t).rootSize, true).rowGrowth;
    });

    expect([unpainted, LayoutMetrics.none.rowGrowth]).toEqual([0, 0]);
    for (const growth of growths)
      expect(growth).toBeCloseTo(0.5, 2);
  });

  it("measures no margin, no gap beside a dock, and the same gap between pages, for an app whose pages touch the window's edges", () => {
    AppearanceFixture.apply(DefaultTheme.theme, ThemeMode.Light, 13);

    expect(measure(13, true)).toEqual([0.25, 0, 0, 10, 2.75, 13.75, 10, 6.25, 26, 25, 12.5]);
  });
});
