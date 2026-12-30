/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { JsonObject } from "@noldova/context.json";
import { type ProductInfo, type ProductTrayItem, ShellSettings } from "@noldova/desktop.runtime";

export class ProductStart {
  public static argumentsOf(product: ProductInfo, platform: string): readonly [tray: readonly ProductTrayItem[] | null, isManyWindows: boolean, offersAgentControl: boolean,
    isTrayIconOnByDefault: boolean, offersWindowOpacity: boolean, fixedSettings: JsonObject] {
    return [product.tray, product.isManyWindows, !Object.isNull(product.permissionsModule), ShellSettings.isTrayIconOnByDefault(platform, product), product.hasWindowOpacity,
      ProductStart.fixedOf(product, platform)];
  }

  private static fixedOf(product: ProductInfo, platform: string): JsonObject {
    return Object.fromEntries(ShellSettings.definitionsFor(platform, product).filter(t => product.isFixed(t.name)).map(t => [t.name.text, product.withAppDefault(t).defaultValue]));
  }
}
