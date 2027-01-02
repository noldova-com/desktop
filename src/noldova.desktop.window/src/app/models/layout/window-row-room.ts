/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Layout } from "./layout.js";
import type { LayoutGeometry } from "./layout-geometry.js";
import { TabListPlace } from "./tab-list-place.js";

export class WindowRowRoom {
  public readonly height: number;
  public readonly growth: number;
  public readonly layout: Layout;

  public constructor(height: number, growth: number, layout: Layout) {
    this.height = height;
    this.growth = growth;
    this.layout = layout;
  }

  public arrange(build: (height: number) => LayoutGeometry): LayoutGeometry {
    const low = build(this.height);
    return this.growth === 0 || !new TabListPlace(low, this.layout, true, false).isRowShared ? low : build(this.height - this.growth);
  }
}
