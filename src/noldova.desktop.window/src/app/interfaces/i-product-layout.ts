/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { IProductViewPlace } from "./i-product-view-place.js";

export interface IProductLayout {
  readonly views: Readonly<Record<string, IProductViewPlace>>;
  readonly collapsedDocks: readonly string[];
}
