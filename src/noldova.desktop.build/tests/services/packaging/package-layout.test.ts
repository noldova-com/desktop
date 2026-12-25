/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { PackageLayout } from "../../../src/services/packaging/package-layout.js";

@TestClass
export class PackageLayoutTests {
  private static readonly ROOT: string = path.resolve("sample-app");
  private static readonly FOLDER: string = path.join(PackageLayoutTests.ROOT, "_build", "package");

  @TestMethod
  public placesEveryPackagingFolderAndFileUnderTheAppsPackageFolder(): void {
    const layout = new PackageLayout(PackageLayoutTests.ROOT);

    Assert.areEqual(JSON.stringify([
      "app", path.join("app", "_build", "product.json"), "npm-cache", "electron", "tool-cache", "out", "smoke", "command", "signing", "archive-check",
      "electron-builder.json", "package-report.json", "package-contents.json", "third-party", "company", "runtime-third-party.txt", "mac-installer-scripts", "entitlements.plist"
    ].map(t => path.join(PackageLayoutTests.FOLDER, t))), JSON.stringify([
      layout.stage, layout.stagedProduct, layout.npmCache, layout.electron, layout.toolCache, layout.output, layout.smoke, layout.command, layout.signing,
      layout.archiveCheck, layout.configuration, layout.report, layout.contents, layout.thirdParty, layout.company, layout.thirdPartyLicenses, layout.macInstallerScripts, layout.macEntitlements
    ]));
  }

  @TestMethod
  public placesTheSigningFolderInTheRunnersTemporaryFolderWhenTheRunnerGivesOne(): void {
    const temporary = path.resolve("runner-temp");

    const layouts = [new PackageLayout(PackageLayoutTests.ROOT, { RUNNER_TEMP: temporary }), new PackageLayout(PackageLayoutTests.ROOT, { RUNNER_TEMP: "" })];

    Assert.areEqual(JSON.stringify([path.join(temporary, "noldova-package-signing"), path.join(PackageLayoutTests.FOLDER, "signing")]), JSON.stringify(layouts.map(t => t.signing)));
    Assert.areEqual(path.join(PackageLayoutTests.FOLDER, "out"), layouts[0]?.output);
  }
}
