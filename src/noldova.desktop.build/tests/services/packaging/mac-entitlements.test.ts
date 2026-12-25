/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { FolderCreation } from "../../../src/services/files/folder-creation.js";
import { MacEntitlements } from "../../../src/services/packaging/mac-entitlements.js";

@TestClass
export class MacEntitlementsTests {
  @TestMethod
  public async addsOnlyWhatTheFileDoesNotNameYetAndRefusesAFileWithoutAPlace(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("desktop-build-");
    const file = path.join(folder, "entitlements.plist");
    const own = "<plist><dict>\n  <key>com.apple.security.device.camera</key>\n  <false/>\n</dict></plist>\n";
    try {
      await writeFile(file, own);
      const kept = await MacEntitlements.readWithAsync(file, ["Camera"]);
      await writeFile(file, "<plist><dict/></plist>");
      const error = await Assert.throwsAsync(() => MacEntitlements.readWithAsync(file, ["Camera"]), BuildException);

      Assert.areEqual(own, kept);
      Assert.areEqual(`${file} has no </dict> to add the camera's or the microphone's entitlement before, so the package cannot be built.`, error.message);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }
}
