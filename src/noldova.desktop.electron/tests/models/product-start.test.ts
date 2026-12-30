/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { Assert, TestClass, TestData, TestMethod } from "@noldova/context.testing";
import { FolderCreation, ProductInfo } from "@noldova/desktop.runtime";

import { ProductStart } from "../../src/models/product-start.js";
import { MainProcessStartFixture } from "../fixtures/main-process-start.fixture.js";

@TestClass
export class ProductStartTests {
  @TestMethod
  @TestData("darwin", false)
  @TestData("win32", true)
  @TestData("linux", true)
  public async handsTheProductsChoicesToTheMainProcessInItsOrder(platform: string, isTrayIconOnByDefault: boolean): Promise<void> {
    const chosen = ProductStart.argumentsOf(await ProductStartTests.readAsync({
      tray: [{ item: "open", text: "Open Studio" }], manyWindows: true, permissionsModule: "studio", windowOpacity: true, shownSettings: []
    }), platform);
    const silent = ProductStart.argumentsOf(await ProductStartTests.readAsync({}), platform);

    Assert.areEqual("open", chosen[0]?.map(t => t.item).join());
    Assert.areEqual(JSON.stringify([true, true, isTrayIconOnByDefault, true, true]), JSON.stringify(chosen.slice(1)));
    Assert.areEqual(JSON.stringify([null, false, false, isTrayIconOnByDefault, false, false]), JSON.stringify(silent));
  }

  @TestMethod
  @TestData(true, "hud")
  @TestData(false, null)
  public async opensAMacOSWindowThatCanTurnTranslucentOnlyForAProductThatOffersWindowOpacity(windowOpacity: boolean, vibrancy: string | null): Promise<void> {
    const product = await ProductStartTests.readAsync({ windowOpacity });

    const electron = await MainProcessStartFixture.startReadyAsync("darwin", undefined, undefined, undefined, undefined, undefined, undefined, ...ProductStart.argumentsOf(product, "darwin"));

    Assert.areEqual(vibrancy, MainProcessStartFixture.firstWindow(electron).options.vibrancy ?? null);
  }

  private static async readAsync(choices: object): Promise<ProductInfo> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-product-start-");
    try {
      const file = join(folder, "product.json");
      await writeFile(file, JSON.stringify({
        name: "Fixture Studio",
        slug: "fixture-studio",
        applicationId: "org.fixtureworks.studio",
        developmentApplicationId: "org.fixtureworks.studio.development",
        dataFolder: ".fixtureworks/studio",
        deviceFolders: { windows: "Fixture Works/Studio", macos: "Fixture Works/Studio Mac", linux: "fixtureworks/studio" },
        dataDirectoryVariable: "FIXTURE_STUDIO_DATA_DIR",
        icons: "assets/fixture-icons",
        windowsPublisher: null,
        updateFeed: null,
        version: "1.2.3",
        build: "abc123",
        ...choices
      }));
      return ProductInfo.read(file);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
