/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";
import { JsonReader } from "@noldova/context.json";

import { BuildException } from "../../exceptions/build.exception.ts";
import { Resources } from "../../resources.ts";

export class PackageMetadata {
  public readonly summary: string;
  public readonly description: string;
  public readonly license: string;

  public constructor(summary: string, description: string, license: string) {
    if (!PackageMetadata.isLine(summary) || summary.length > Resources.packageSummaryLimit)
      throw new BuildException(Resources.packageSummaryInvalid);
    if (!PackageMetadata.isLine(description))
      throw new BuildException(Resources.packageDescriptionInvalid);
    if (!PackageMetadata.isLine(license))
      throw new BuildException(Resources.packageLicenseInvalid);

    this.summary = summary;
    this.description = description;
    this.license = license;
  }

  public static async readAsync(root: string): Promise<PackageMetadata> {
    let manifest: JsonReader;
    try {
      manifest = JsonReader.parse(await readFile(path.join(root, Resources.packageManifestFileName), Resources.textEncoding));
    }
    catch (error) {
      throw new BuildException(Resources.rootManifestUnreadable, new ExceptionOptions(error));
    }
    return PackageMetadata.fromManifest(manifest);
  }

  public static fromManifest(manifest: JsonReader): PackageMetadata {
    const summary = PackageMetadata.readText(manifest, Resources.descriptionField) ?? String.empty;
    return new PackageMetadata(summary, PackageMetadata.readDescription(manifest) ?? summary, PackageMetadata.readText(manifest, Resources.licenseField) ?? String.empty);
  }

  private static readDescription(manifest: JsonReader): string | null {
    let section = manifest;
    for (const name of [Resources.manifestDesktopField, Resources.manifestPackagingField]) {
      if (!section.hasField(name) || !Object.isPlainObject(section.readValue(name)))
        return null;
      section = section.readObject(name);
    }
    return PackageMetadata.readText(section, Resources.descriptionField);
  }

  private static readText(record: JsonReader, field: string): string | null {
    if (!record.hasField(field))
      return null;
    const value = record.readValue(field);
    return Object.isString(value) ? value : String.empty;
  }

  private static isLine(text: string): boolean {
    return !String.isNullOrWhitespace(text) && !Resources.productLineBreakPattern.test(text);
  }
}
