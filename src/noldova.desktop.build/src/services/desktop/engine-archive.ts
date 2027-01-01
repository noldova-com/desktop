/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readdir, realpath } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";

import { BuildException } from "../../exceptions/build.exception.ts";
import type { IEngineUnpacker } from "../../interfaces/i-engine-unpacker.ts";
import { Resources } from "../../resources.ts";

export class EngineArchive {
  public static async unpackAsync(archive: string, folder: string, unpacker: unknown = EngineArchive.load()): Promise<void> {
    if (!EngineArchive.isUnpacker(unpacker))
      throw new BuildException(Resources.engineUnpackerMissing);
    try {
      await unpacker.extract(archive, { dir: folder });
    }
    catch (error) {
      throw new BuildException(Resources.formatEngineUnpackFailed(error), new ExceptionOptions(error));
    }
    await EngineArchive.requireContainedAsync(folder);
  }

  public static async requireContainedAsync(folder: string): Promise<void> {
    const root = await realpath(folder);
    for (const entry of (await readdir(root, { recursive: true, withFileTypes: true })).filter(t => t.isSymbolicLink())) {
      const link = path.join(entry.parentPath, entry.name);
      const target = await realpath(link).catch(() => null);
      if (Object.isNull(target) || !target.startsWith(`${root}${path.sep}`))
        throw new BuildException(Resources.formatEngineLinkOutside(path.relative(root, link)));
    }
  }

  private static load(): unknown {
    return createRequire(createRequire(import.meta.url).resolve(Resources.electronManifestModule))(Resources.engineUnpackerPackage);
  }

  private static isUnpacker(value: unknown): value is IEngineUnpacker {
    return Object.isObject(value) && Object.isFunction(Reflect.get(value, Resources.engineUnpackField));
  }
}
