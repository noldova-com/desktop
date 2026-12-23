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
import { JsonReader } from "@noldova/context.json";
import { Assert, TestClass, TestMethod } from "@noldova/context.testing";

import { BuildException } from "../../../src/exceptions/build.exception.js";
import { PackageMetadata } from "../../../src/models/packaging/package-metadata.js";
import { FolderCreation } from "../../../src/services/files/folder-creation.js";

@TestClass
export class PackageMetadataTests {
  private static readonly SUMMARY: string = "The root package.json's description must say in one line of at most 80 characters what the app is; the Debian package shows it.";
  private static readonly DESCRIPTION: string = "The root package.json's desktop.packaging.description must be one line of text.";
  private static readonly LICENSE: string = "The root package.json's license must name the app's license, such as MIT; the Debian package shows it.";

  @TestMethod
  public async readsTheSummaryTheDescriptionAndTheLicenseOfTheRootManifestAsync(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("package-metadata-");
    try {
      await writeFile(path.join(folder, "package.json"), JSON.stringify({ description: "Keeps samples", license: "MIT", desktop: { packaging: { description: "Keeps them in order." } } }));

      const metadata = await PackageMetadata.readAsync(folder);

      Assert.areEqual("Keeps samples|Keeps them in order.|MIT", `${metadata.summary}|${metadata.description}|${metadata.license}`);
    }
    finally {
      await rm(folder, { recursive: true });
    }
  }

  @TestMethod
  public async saysWhenTheRootManifestCannotBeReadAsync(): Promise<void> {
    const folder = await FolderCreation.createTemporaryAsync("package-metadata-");
    try {
      const error = await Assert.throwsAsync(() => PackageMetadata.readAsync(folder), BuildException);

      Assert.areEqual("The root package.json could not be read as JSON.", error.message);
      Assert.isDefined(error.cause);
    }
    finally {
      await rm(folder, { recursive: true });
    }
  }

  @TestMethod
  public describesAnAppWithoutADescriptionOfItsOwnByItsSummary(): void {
    for (const more of [{}, { desktop: null }, { desktop: {} }, { desktop: { packaging: {} } }])
      Assert.areEqual("Keeps samples", PackageMetadata.fromManifest(JsonReader.fromValue({ description: "Keeps samples", license: "MIT", ...more })).description);
  }

  @TestMethod
  public refusesAMissingOrUnusableSummaryDescriptionOrLicense(): void {
    PackageMetadataTests.refuses({ license: "MIT" }, PackageMetadataTests.SUMMARY);
    for (const description of [5, " ", "Two\nlines", "x".repeat(81)])
      PackageMetadataTests.refuses({ description, license: "MIT" }, PackageMetadataTests.SUMMARY);
    for (const description of [5, " ", "Two\nlines"])
      PackageMetadataTests.refuses({ description: "x".repeat(80), license: "MIT", desktop: { packaging: { description } } }, PackageMetadataTests.DESCRIPTION);
    PackageMetadataTests.refuses({ description: "Keeps samples" }, PackageMetadataTests.LICENSE);
    for (const license of [5, " ", "MIT\nor so"])
      PackageMetadataTests.refuses({ description: "Keeps samples", license }, PackageMetadataTests.LICENSE);
  }

  private static refuses(manifest: unknown, message: string): void {
    Assert.areEqual(message, Assert.throws(() => PackageMetadata.fromManifest(JsonReader.fromValue(manifest)), BuildException).message);
  }
}
