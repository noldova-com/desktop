/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { FolderCreation } from "../../../src/services/files/folder-creation.js";
import { EngineLicenses } from "../../../src/services/packaging/engine-licenses.js";

@TestClass
export class EngineLicensesTests {
  @TestMethod
  public async findsTheResourcesOfAnUnpackedPackageOnEachSystemAndBothLicensesInThem(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("engine-licenses-");
    try {
      for (const [platform, segments] of [["windows", ["resources"]], ["macos", ["Sample App.app", "Contents", "Resources"]], ["linux", ["resources"]]] as const) {
        const unpacked = path.join(folder, platform);
        const licenses = path.join(unpacked, ...segments, "licenses");
        await FolderCreation.createAsync(licenses);
        await writeFile(path.join(licenses, "LICENSE.electron.txt"), "license");
        await writeFile(path.join(licenses, "LICENSES.chromium.html"), "licenses");

        Assert.areEqual("The package holds the license texts of Electron and Chromium.",
          await EngineLicenses.verifyPackagedAsync(EngineLicenses.resourcesOf(unpacked, platform, "Sample App")));
      }
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  @TestMethod
  public async refusesAFolderInALicensesPlace(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("engine-licenses-");
    try {
      const file = path.join(folder, "licenses", "LICENSE.electron.txt");
      await mkdir(file, { recursive: true });

      const error = await Assert.throwsAsync(() => EngineLicenses.verifyPackagedAsync(folder), BuildException);

      Assert.areEqual(`${file} is missing or empty, so the package would ship without a license text of Electron or Chromium.`, error.message);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
