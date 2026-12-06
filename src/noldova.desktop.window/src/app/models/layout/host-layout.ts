/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { DockSide } from "../../enums/dock-side.js";
import type { IProductLayout } from "../../interfaces/i-product-layout.js";
import type { IProductViewPlace } from "../../interfaces/i-product-view-place.js";
import { ViewType } from "./view-type.js";

export class HostLayout {
  private readonly places: ReadonlyMap<string, IProductViewPlace>;
  public readonly collapsedDocks: ReadonlySet<DockSide>;

  public constructor(layout: IProductLayout) {
    this.places = new Map(Object.entries(layout.views));
    this.collapsedDocks = new Set(Object.values(DockSide).filter(t => layout.collapsedDocks.includes(t)));
  }

  public place(view: ViewType): ViewType {
    const place = this.places.get(view.name);
    if (Object.isUndefined(place))
      return view;
    return new ViewType(view.name, Object.values(DockSide).find(t => t === place.side) ?? view.defaultSide, view.isShownByDefault, view.hasInstances, view.tabRowPlace,
      view.isRenamable, place.group ?? view.defaultGroup, place.order ?? view.defaultOrder);
  }
}
