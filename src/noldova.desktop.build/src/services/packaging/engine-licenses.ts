/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { stat } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { BuildException } from "../../exceptions/build.exception.ts";
import { Resources } from "../../resources.ts";

export class EngineLicenses {
  public static async verifySourceAsync(distribution: string): Promise<void> {
    for (const name of Resources.engineLicenses.keys())
      await EngineLicenses.requireAsync(path.join(distribution, name));
  }

  public static async verifyPackagedAsync(resources: string): Promise<string> {
    for (const name of Resources.engineLicenses.values())
      await EngineLicenses.requireAsync(path.join(resources, Resources.packagedLicensesFolder, name));
    return Resources.engineLicensesVerified;
  }

  public static resourcesOf(unpacked: string, platform: string, productName: string): string {
    return platform === Resources.macosTarget ? path.join(unpacked, `${productName}${Resources.appBundleExtension}`, ...Resources.macResourcesSegments)
      : path.join(unpacked, Resources.packagedResourcesFolder);
  }

  private static async requireAsync(file: string): Promise<void> {
    const status = await stat(file).catch(() => null);
    if (Object.isNull(status) || !status.isFile() || status.size === 0)
      throw new BuildException(Resources.formatEngineLicenseMissing(file));
  }
}
