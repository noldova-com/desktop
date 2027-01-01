/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFile, writeFile } from "node:fs/promises";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";
import { JsonReader } from "@noldova/context.json";

import { BuildException } from "../../exceptions/build.exception.ts";
import { PackedEngine } from "./packed-engine.ts";
import { PackedModule } from "./packed-module.ts";
import { Resources } from "../../resources.ts";

export class PackageContents {
  public readonly version: string;
  public readonly unpackedFiles: readonly string[];
  public readonly modules: readonly PackedModule[];
  public readonly hasWebViews: boolean;
  public readonly engine: PackedEngine;

  public constructor(version: string, unpackedFiles: readonly string[], modules: readonly PackedModule[], hasWebViews: boolean, engine: PackedEngine) {
    this.version = version;
    this.unpackedFiles = unpackedFiles;
    this.modules = modules;
    this.hasWebViews = hasWebViews;
    this.engine = engine;
  }

  public static async readAsync(file: string): Promise<PackageContents> {
    try {
      const contents = JsonReader.parse(await readFile(file, Resources.textEncoding));
      return new PackageContents(contents.readString(Resources.packageContentsVersionField), contents.readStringArray(Resources.packageContentsUnpackedField),
        contents.readObjectArray(Resources.packageContentsModulesField).map(t => PackedModule.read(t)), contents.readBoolean(Resources.packageContentsWebViewsField),
        PackedEngine.read(contents.readObject(Resources.packageContentsEngineField)));
    }
    catch (error) {
      throw new BuildException(Resources.formatPackageContentsUnreadable(file), new ExceptionOptions(error));
    }
  }

  public async writeAsync(file: string): Promise<void> {
    await writeFile(file, Resources.formatJsonFile({ version: this.version, unpackedFiles: this.unpackedFiles, modules: this.modules, hasWebViews: this.hasWebViews, engine: this.engine }));
  }
}
