/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { readdir, realpath } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";
import { fileURLToPath } from "node:url";

import "@noldova/context.core";
import { CodePointComparer } from "@noldova/context.text";

import { BuildException } from "../../exceptions/build.exception.ts";
import type { BundledPackage } from "../../models/packaging/bundled-package.ts";
import { Resources } from "../../resources.ts";
import { PackageBundle } from "./package-bundle.ts";
import { PackageCode } from "./package-code.ts";

export class StageBundle {
  private static readonly STACKS: string = fileURLToPath(new URL(`${Resources.sourceStacksEntryName}${path.extname(import.meta.filename)}`, import.meta.url));

  public static async bundleAsync(folder: string, unpacked: ReadonlySet<string>, output: Writable): Promise<readonly BundledPackage[]> {
    const stage = await realpath(folder);
    const names = await StageBundle.listNamesAsync(path.join(stage, Resources.nodeModulesFolder, Resources.noldovaScope));
    const bundles = names.map(t => new PackageBundle(stage, t, unpacked));
    const named = PackageCode.listNamed((await Promise.all(bundles.map(t => t.readAsync()))).flat());
    const packages = await Promise.all(bundles.map(t => t.bundleAsync(named)));
    if (!packages.some(t => t.before > 0 && Object.isNull(t.reason)))
      return StageBundle.report(packages, output);
    const { build } = await import("esbuild");
    await build({ entryPoints: [StageBundle.STACKS], outfile: path.join(stage, Resources.sourceStacksFile), bundle: true, format: "esm", platform: "node", target: "esnext", packages: "external",
      legalComments: "inline", logLevel: "silent" });
    return StageBundle.report(packages, output);
  }

  public static async requireOwnFilesAsync(folder: string): Promise<void> {
    const root = await realpath(folder);
    if ((await readdir(root)).includes(Resources.sourceStacksFile))
      throw new BuildException(Resources.bundleStacksExist);
    const linked: string[] = [];
    for (const name of await StageBundle.listNamesAsync(path.join(root, Resources.nodeModulesFolder, Resources.noldovaScope))) {
      const place = path.join(root, Resources.nodeModulesFolder, ...name.split(Resources.pathSegmentSeparator));
      if (await realpath(place) !== place)
        linked.push(name);
    }
    if (linked.length > 0)
      throw new BuildException(Resources.formatBundleLinked(linked));
  }

  private static report(packages: readonly BundledPackage[], output: Writable): readonly BundledPackage[] {
    output.write(Resources.formatStageBundled(packages));
    return packages;
  }

  private static async listNamesAsync(scope: string): Promise<readonly string[]> {
    return !existsSync(scope) ? [] : (await readdir(scope))
      .filter(t => existsSync(path.join(scope, t, Resources.packageManifestFileName)))
      .map(t => `${Resources.noldovaScope}${t}`)
      .sort((left, right) => CodePointComparer.compare(left, right));
  }
}
