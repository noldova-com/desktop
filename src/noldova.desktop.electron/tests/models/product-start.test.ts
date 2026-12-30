/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";

import { ProductStart } from "../../src/models/product-start.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";
import { ProductFileFixture } from "../fixtures/product-file.fixture.js";

@TestClass
export class ProductStartTests {
  @TestMethod
  @TestData("darwin", false)
  @TestData("win32", true)
  @TestData("linux", true)
  public async handsTheProductsChoicesToTheMainProcessInItsOrder(platform: string, isTrayIconOnByDefault: boolean): Promise<void> {
    const chosen = ProductStart.argumentsOf(await ProductFileFixture.readAsync({
      tray: [{ item: "open", text: "Open Studio" }], manyWindows: true, permissionsModule: "studio", windowOpacity: true, shownSettings: []
    }), platform);
    const silent = ProductStart.argumentsOf(await ProductFileFixture.readAsync({}), platform);

    Assert.areEqual("open", chosen[0]?.map(t => t.item).join());
    Assert.areEqual(JSON.stringify([true, true, isTrayIconOnByDefault, true]), JSON.stringify(chosen.slice(1, 5)));
    Assert.areEqual(JSON.stringify([null, false, false, isTrayIconOnByDefault, false, {}]), JSON.stringify(silent));
    Assert.areEqual(JSON.stringify([13, 12, isTrayIconOnByDefault]), JSON.stringify(["desktop.messageSize", "desktop.codeSize", "desktop.trayIcon"].map(t => chosen[5][t])));
    Assert.isUndefined(chosen[5]["desktop.mode"]);
  }

  @TestMethod
  @TestData(true, "hud")
  @TestData(false, null)
  public async opensAMacOSWindowThatCanTurnTranslucentOnlyForAProductThatOffersWindowOpacity(windowOpacity: boolean, vibrancy: string | null): Promise<void> {
    const product = await ProductFileFixture.readAsync({ windowOpacity });

    const electron = await MainProcessStartFixture.startReadyAsync("darwin", undefined, undefined, undefined, undefined, undefined, undefined, ...ProductStart.argumentsOf(product, "darwin"));

    Assert.areEqual(vibrancy, MainProcessStartFixture.firstWindow(electron).options.vibrancy ?? null);
  }
}
