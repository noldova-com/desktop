/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import type { BuildOptions, Metafile, Plugin } from "esbuild";

import "@noldova/context.core";
import { JsonReader, type JsonValue } from "@noldova/context.json";
import { CodePointComparer } from "@noldova/context.text";

import { BuildException } from "../../exceptions/build.exception.ts";
import { BundledPackage } from "../../models/packaging/bundled-package.ts";
import { Resources } from "../../resources.ts";
import { FolderCreation } from "../files/folder-creation.ts";
import { TextFile } from "../files/text-file.ts";
import { PackageNaming } from "../packages/package-naming.ts";
import { PackageCode } from "./package-code.ts";

export class PackageBundle {
  private readonly stage: string;
  private readonly name: string;
  private readonly folder: string;
  private readonly unpacked: ReadonlySet<string>;
  private readonly texts: Map<string, string> = new Map();

  public constructor(stage: string, name: string, unpacked: ReadonlySet<string>) {
    this.stage = stage;
    this.name = name;
    this.folder = path.join(stage, Resources.nodeModulesFolder, ...name.split(Resources.pathSegmentSeparator));
    this.unpacked = unpacked;
  }

  public static verify(name: string, result: Metafile, entries: readonly string[]): void {
    const held = Object.values(result.outputs).flatMap(t => Object.entries(t.inputs)).filter(([, input]) => input.bytesInOutput > 0).map(([file]) => file);
    const wrong = held.filter((t, index) => held.indexOf(t) !== index || t.startsWith(Resources.parentFolderPrefix));
    if (wrong.length > 0)
      throw new BuildException(Resources.formatBundleCopied(name, wrong));
    const lost = entries.filter(t => !(t in result.outputs));
    if (lost.length > 0)
      throw new BuildException(Resources.formatBundleEntriesLost(name, lost));
  }

  public async readAsync(): Promise<readonly string[]> {
    for (const file of await this.listCodeAsync())
      this.texts.set(file, await TextFile.readAsync(path.join(this.folder, file)));
    return [...this.texts.values()];
  }

  public async bundleAsync(named: ReadonlySet<string>): Promise<BundledPackage> {
    const files = [...this.texts.keys()];
    const targets = PackageBundle.listTargets(JsonReader.parse(await TextFile.readAsync(path.join(this.folder, Resources.packageManifestFileName))));
    const open = targets.filter(t => t.includes(Resources.nameContinues) && files.some(u => Resources.formatTargetPattern(t).test(u)));
    if (open.length > 0)
      return this.leave(files, Resources.formatBundleEntriesOpen(open));
    const exported = targets.filter(t => !t.includes(Resources.nameContinues) && Resources.codeFilePattern.test(t));
    if (exported.length === 0)
      return this.leave(files, Resources.bundleNoEntries);
    const missing = exported.filter(t => !files.includes(t));
    if (missing.length > 0)
      return this.leave(files, Resources.formatBundleEntriesMissing(missing));
    const unknown = [...this.texts].filter(([, text]) => Resources.moduleFieldPattern.test(text)).map(([file]) => file);
    if (unknown.length > 0)
      return this.leave(files, Resources.formatBundleFieldsUnknown(unknown));

    const { build } = await import("esbuild");
    let graph: Metafile;
    try {
      graph = (await build({ ...this.createOptions(files), metafile: true, write: false })).metafile;
    }
    catch (error) {
      return this.leave(files, Resources.formatBundleUnreadable(error));
    }
    const code = new PackageCode(this.texts, PackageBundle.readImports(graph), exported, named);
    const entries = code.listEntries();
    const bundled = code.reach(entries);
    const fixed = [...bundled].filter(t => this.unpacked.has(this.locateInStage(t)) || path.extname(t) !== Resources.scriptFileExtension);
    if (fixed.length > 0)
      return this.leave(files, Resources.formatBundleFilesFixed(fixed));

    const banner = PackageNaming.isContext(this.name) ? String.empty : Resources.bundleBanner;
    const result = await build({ ...this.createOptions(entries), banner: { js: banner }, define: Resources.moduleAddressDefines, plugins: [this.createAddresses()], metafile: true, write: false });
    PackageBundle.verify(this.name, result.metafile, entries);
    for (const file of new Set([...bundled, ...code.listEmpty()]))
      for (const old of [file, `${file}${Resources.sourceMapExtension}`])
        await rm(path.join(this.folder, old), { force: true });
    for (const output of result.outputFiles) {
      await FolderCreation.createAsync(path.dirname(output.path));
      await writeFile(output.path, output.text.replace(Resources.bundleStacksPlace, this.locateStacks(output.path)));
    }
    return new BundledPackage(this.name, files.length, (await this.listCodeAsync()).length);
  }

  private static readImports(graph: Metafile): ReadonlyMap<string, readonly string[]> {
    return new Map(Object.entries(graph.inputs).map(([file, input]) => [file, input.imports.filter(t => t.external !== true).map(t => t.path)] as const));
  }

  private static listTargets(manifest: JsonReader): readonly string[] {
    const fields = manifest.toJson();
    const targets = [fields[Resources.manifestExportsField], fields[Resources.manifestBinField]].flatMap(t => PackageBundle.listTexts(t));
    return [...new Set(targets.map(t => path.posix.normalize(t)))];
  }

  private static listTexts(value: JsonValue | undefined): readonly string[] {
    if (Object.isString(value))
      return [value];
    return Object.isPlainObject(value) || Array.isArray(value) ? Object.values(value).flatMap(t => PackageBundle.listTexts(t)) : [];
  }

  private leave(files: readonly string[], reason: string): BundledPackage {
    return new BundledPackage(this.name, files.length, files.length, reason);
  }

  private createOptions(entries: readonly string[]): BuildOptions {
    return {
      absWorkingDir: this.folder,
      entryPoints: entries.map(t => `${Resources.currentFolderPrefix}${t}`),
      outbase: this.folder,
      outdir: this.folder,
      allowOverwrite: true,
      bundle: true,
      splitting: true,
      format: "esm",
      platform: "node",
      target: "esnext",
      packages: "external",
      preserveSymlinks: true,
      keepNames: true,
      legalComments: "eof",
      sourcemap: "linked",
      sourcesContent: false,
      logLevel: "silent"
    };
  }

  private createAddresses(): Plugin {
    return {
      name: Resources.bundleAddressesPlugin,
      setup: build => {
        build.onLoad({ filter: Resources.codeFilePattern }, ({ path: file }) => {
          const place = path.relative(this.folder, file).split(path.sep).join(Resources.pathSegmentSeparator);
          const text = this.texts.get(place);
          return Object.isUndefined(text) || !Resources.moduleAddressPattern.test(text) ? null
            : { contents: Resources.formatModuleAddresses(this.name, place, text), loader: "js", resolveDir: path.dirname(file) };
        });
      }
    };
  }

  private locateStacks(file: string): string {
    return path.relative(path.dirname(file), path.join(this.stage, Resources.sourceStacksFile)).split(path.sep).join(Resources.pathSegmentSeparator);
  }

  private locateInStage(file: string): string {
    return path.posix.join(Resources.nodeModulesFolder, this.name, file);
  }

  private async listCodeAsync(): Promise<readonly string[]> {
    return (await readdir(this.folder, { recursive: true, withFileTypes: true }))
      .filter(t => t.isFile() && Resources.codeFilePattern.test(t.name))
      .map(t => path.relative(this.folder, path.join(t.parentPath, t.name)).split(path.sep).join(Resources.pathSegmentSeparator))
      .filter(t => !t.split(Resources.pathSegmentSeparator).includes(Resources.nodeModulesFolder))
      .sort((left, right) => CodePointComparer.compare(left, right));
  }
}
