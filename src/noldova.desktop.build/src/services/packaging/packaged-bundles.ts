/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";
import { JsonReader } from "@noldova/context.json";

import { BuildException } from "../../exceptions/build.exception.ts";
import { Resources } from "../../resources.ts";
import { AsarArchive } from "./asar-archive.ts";

export class PackagedBundles {
  public static async verifyAsync(archive: string): Promise<string> {
    const holders = new Map<string, string>();
    const packages = new Set<string>();
    for (const file of await AsarArchive.listFilesAsync(archive)) {
      const name = Resources.packagedMapPattern.exec(file)?.[1];
      if (Object.isUndefined(name))
        continue;
      packages.add(name);
      const map = JsonReader.parse(String(await AsarArchive.readTextAsync(archive, file.split(Resources.pathSegmentSeparator))));
      for (const source of map.readStringArray(Resources.sourceMapSourcesField)) {
        const key = `${name} ${path.posix.join(path.posix.dirname(file), source)}`;
        const holder = holders.get(key);
        if (!Object.isUndefined(holder))
          throw new BuildException(Resources.formatPackagedCopy(archive, source, holder, file));
        holders.set(key, file);
      }
    }
    return Resources.formatPackagedOnce(holders.size, packages.size);
  }
}
