/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rm, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { PackageContents } from "../../../src/models/packaging/package-contents.js";
import { PackedModule } from "../../../src/models/packaging/packed-module.js";
import { Resources } from "../../../src/resources.js";
import { FolderCreation } from "../../../src/services/files/folder-creation.js";
import { PackedEngineFixture } from "../../fixtures/packed-engine.fixture.js";

@TestClass
export class PackageContentsTests {
  @TestMethod
  public readsWhatItWrote(): Promise<void> {
    return PackageContentsTests.withFileAsync(async file => {
      const contents = new PackageContents("1.2.3-internal.7", ["**/*.node"], [
        PackedModule.fromDeclaration({ id: "notes", platforms: null, dependencies: [], switchSetting: null }),
        PackedModule.fromDeclaration({ id: "screen", platforms: ["macos"], dependencies: ["notes"], switchSetting: "screen.enabled" })
      ], true, PackedEngineFixture.create("44.9.1+sample.2"));

      await contents.writeAsync(file);
      const read = await PackageContents.readAsync(file);

      Assert.areEqual(JSON.stringify(contents), JSON.stringify(read));
      Assert.isTrue(read.hasWebViews);
      Assert.areEqual("44.9.1+sample.2", read.engine.version);
      Assert.areEqual("44.9.1", read.engine.startedVersion);
      Assert.areEqual(2, read.engine.licenses.size);
    });
  }

  @TestMethod
  public namesAFileThatIsMissingOrHoldsSomethingElse(): Promise<void> {
    return PackageContentsTests.withFileAsync(async file => {
      const missing = await Assert.throwsAsync(() => PackageContents.readAsync(file), BuildException);
      await writeFile(file, "{}");
      const other = await Assert.throwsAsync(() => PackageContents.readAsync(file), BuildException);

      Assert.areEqual(Resources.formatPackageContentsUnreadable(file), missing.message);
      Assert.areEqual(Resources.formatPackageContentsUnreadable(file), other.message);
    });
  }

  private static async withFileAsync(run: (file: string) => Promise<void>): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("package-contents-");
    try {
      await run(path.join(folder, Resources.packageContentsFile));
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 25 });
    }
  }
}
