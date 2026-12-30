/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ProductInfo, type ProductTrayItem, ShellSettings } from "@noldova/desktop.runtime";

export class ProductStart {
  public static argumentsOf(product: ProductInfo, platform: string): readonly [tray: readonly ProductTrayItem[] | null, isManyWindows: boolean, offersAgentControl: boolean,
    isTrayIconOnByDefault: boolean, offersWindowOpacity: boolean, isTrayIconFixed: boolean] {
    return [product.tray, product.isManyWindows, !Object.isNull(product.permissionsModule), ShellSettings.isTrayIconOnByDefault(platform, product), product.hasWindowOpacity,
      product.isFixed(ShellSettings.trayIcon)];
  }
}
