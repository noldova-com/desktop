/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { constants } from "node:fs";
import { copyFile, cp, mkdir, readdir, realpath, rename, rm } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { CodePointComparer } from "@noldova/context.text";

import { BuildException } from "../../exceptions/build.exception.ts";
import { BundledPackage } from "../../models/packaging/bundled-package.ts";
import { Resources } from "../../resources.ts";
import { FileErrors } from "../files/file-errors.ts";
import { FolderCreation } from "../files/folder-creation.ts";

export class InstalledBundle {
  private readonly root: string;
  private readonly modules: string;
  private readonly scope: string;
  private readonly copy: typeof cp;

  public constructor(root: string, copy: typeof cp = cp) {
    this.root = root;
    this.modules = path.join(root, Resources.nodeModulesFolder);
    this.scope = path.join(this.modules, Resources.noldovaScope);
    this.copy = copy;
  }

  public async copyAsync(): Promise<string> {
    if ((await readdir(this.root)).includes(Resources.sourceStacksFile))
      throw new BuildException(Resources.bundleStacksExist);
    const linked: string[] = [];
    for (const place of [this.scope, ...(await this.listAsync()).map(t => path.join(this.scope, t))])
      if (await realpath(place) !== path.resolve(place))
        linked.push(path.relative(this.root, place).split(path.sep).join(Resources.pathSegmentSeparator));
    if (linked.length > 0)
      throw new BuildException(Resources.formatBundleLinked(linked));
    const stage = await FolderCreation.createTemporaryAsync(Resources.bundleStagePrefix, this.modules);
    try {
      await this.copy(this.scope, path.join(stage, Resources.nodeModulesFolder, Resources.noldovaScope), { recursive: true, verbatimSymlinks: true });
    }
    catch (error) {
      await this.removeAsync(stage);
      throw error;
    }
    return stage;
  }

  public async listNestedAsync(): Promise<readonly BundledPackage[]> {
    const nested: BundledPackage[] = [];
    const seen = new Set<string>();
    const open = [this.modules];
    for (const modules of open) {
      const place = await realpath(modules).catch((error: unknown) => InstalledBundle.whenMissing(error, null));
      if (Object.isNull(place) || seen.has(place))
        continue;
      seen.add(place);
      const names = await readdir(modules);
      for (const name of names.filter(t => t.startsWith(Resources.packageScopePrefix)))
        names.push(...(await readdir(path.join(modules, name))).map(t => `${name}${Resources.pathSegmentSeparator}${t}`));
      for (const name of names.filter(t => !t.startsWith(Resources.hiddenEntryPrefix))) {
        const folder = path.join(modules, name);
        open.push(path.join(folder, Resources.nodeModulesFolder));
        if (modules === this.modules || !name.startsWith(Resources.noldovaScope))
          continue;
        const count = await InstalledBundle.countCodeAsync(folder);
        nested.push(new BundledPackage(path.relative(this.modules, folder).split(path.sep).join(Resources.pathSegmentSeparator), count, count, Resources.bundleNested));
      }
    }
    return nested.sort((left, right) => CodePointComparer.compare(left.name, right.name));
  }

  public async replaceAsync(stage: string, names: readonly string[]): Promise<void> {
    const kept = path.join(stage, Resources.bundleReplacedFolder);
    const stacks = path.join(this.root, Resources.sourceStacksFile);
    const undo: (() => Promise<void>)[] = [];
    try {
      await copyFile(path.join(stage, Resources.sourceStacksFile), stacks, constants.COPYFILE_EXCL);
      undo.push(() => rm(stacks));
      for (const name of names) {
        const old = path.join(kept, name);
        const own = path.join(this.modules, name);
        const bundled = path.join(stage, Resources.nodeModulesFolder, name);
        await mkdir(path.dirname(old), { recursive: true });
        await rename(own, old);
        undo.push(() => rename(old, own));
        await rename(bundled, own);
        undo.push(() => rename(own, bundled));
      }
    }
    catch (error) {
      for (const step of undo.reverse())
        await step();
      throw error;
    }
  }

  public async removeAsync(stage: string): Promise<void> {
    await rm(stage, { recursive: true, force: true, maxRetries: Resources.removeRetries, retryDelay: Resources.removeRetryDelay });
  }

  private async listAsync(): Promise<readonly string[]> {
    const names = await readdir(this.scope).catch((error: unknown) => InstalledBundle.whenMissing(error, null));
    if (Object.isNull(names))
      throw new BuildException(Resources.bundleNothingInstalled);
    return names;
  }

  private static async countCodeAsync(folder: string): Promise<number> {
    return (await readdir(folder, { recursive: true, withFileTypes: true })).filter(t => t.isFile() && Resources.codeFilePattern.test(t.name)
      && !path.relative(folder, t.parentPath).split(path.sep).includes(Resources.nodeModulesFolder)).length;
  }

  private static whenMissing<T>(error: unknown, value: T): T {
    if (!FileErrors.isMissing(error))
      throw error;
    return value;
  }
}
