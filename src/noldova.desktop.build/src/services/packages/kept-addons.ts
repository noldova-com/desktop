/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { copyFile, readFile, rename, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import type { NodeGyp } from "../toolchain/node-gyp.ts";
import type { VisualStudio } from "../toolchain/visual-studio.ts";
import { FolderCreation } from "../files/folder-creation.ts";
import { Resources } from "../../resources.ts";
import { ContentHash } from "./content-hash.ts";

export class KeptAddons {
  private readonly folder: string;
  private readonly nodeGyp: NodeGyp;
  private readonly visualStudio: VisualStudio;
  private readonly environment: NodeJS.ProcessEnv;
  private readonly log: Writable;

  public constructor(folder: string, nodeGyp: NodeGyp, visualStudio: VisualStudio, environment: NodeJS.ProcessEnv, log: Writable = process.stderr) {
    this.folder = folder;
    this.nodeGyp = nodeGyp;
    this.visualStudio = visualStudio;
    this.environment = environment;
    this.log = log;
  }

  public static open(environment: NodeJS.ProcessEnv, nodeGyp: NodeGyp, visualStudio: VisualStudio): KeptAddons | null {
    const folder = environment[Resources.keptAddonsVariable] ?? String.empty;
    return folder.length === 0 || !Object.isUndefined(environment[Resources.githubActionsVariable]) ? null : new KeptAddons(folder, nodeGyp, visualStudio, environment);
  }

  public async identifyAsync(target: string, source: string, project: string): Promise<string | null> {
    try {
      return ContentHash.ofParts([
        target,
        os.release(),
        process.version,
        await this.nodeGyp.readVersionAsync(),
        ...Resources.addonRebuildArguments,
        await ContentHash.ofFileAsync(source),
        await ContentHash.ofFileAsync(project),
        ...this.listSettings(),
        ...await this.visualStudio.describeAsync()
      ]);
    }
    catch (error) {
      this.log.write(Resources.formatAddonUnidentified(path.basename(source), String(error)));
      return null;
    }
  }

  public async takeAsync(key: string, file: string): Promise<boolean> {
    const kept = this.locate(key);
    try {
      await copyFile(path.join(kept, Resources.keptAddonFile), file);
      return await ContentHash.ofFileAsync(file) === await readFile(path.join(kept, Resources.keptAddonHashFile), Resources.textEncoding);
    }
    catch {
      return false;
    }
  }

  public async keepAsync(key: string, file: string): Promise<void> {
    try {
      await FolderCreation.createAsync(this.folder);
      const added = await FolderCreation.createTemporaryAsync(Resources.keptAddonTemporaryPrefix, this.folder);
      await copyFile(file, path.join(added, Resources.keptAddonFile));
      await writeFile(path.join(added, Resources.keptAddonHashFile), await ContentHash.ofFileAsync(file));
      await rm(this.locate(key), { recursive: true, force: true });
      await rename(added, this.locate(key));
    }
    catch (error) {
      this.log.write(Resources.formatAddonNotKept(path.basename(file), this.folder, String(error)));
    }
  }

  private locate(key: string): string {
    return path.join(this.folder, key);
  }

  private listSettings(): readonly string[] {
    return Object.entries(this.environment).filter(([name]) => Resources.addonSettingPattern.test(name)).map(([name, value]) => `${name.toUpperCase()}=${value}`).sort();
  }
}
