/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { FolderCreation, ProductInfo } from "@noldova/desktop.runtime";

export class ProductFileFixture {
  public static async readAsync(choices: object): Promise<ProductInfo> {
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
