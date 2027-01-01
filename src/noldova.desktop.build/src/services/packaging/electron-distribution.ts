/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { cp, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";

import { BuildException } from "../../exceptions/build.exception.ts";
import { EngineLicenses } from "./engine-licenses.ts";
import type { EngineSelection } from "../desktop/engine-selection.ts";
import { Resources } from "../../resources.ts";

export class ElectronDistribution {
  private readonly selection: EngineSelection;

  public readonly folder: string;

  public constructor(selection: EngineSelection, folder: string) {
    this.selection = selection;
    this.folder = folder;
  }

  public async copyAsync(): Promise<void> {
    const source = this.selection.distribution;
    const version = path.join(source, Resources.electronVersionFile);
    await EngineLicenses.verifySourceAsync(source);
    await rm(this.folder, { recursive: true, force: true });
    await cp(source, this.folder, {
      recursive: true,
      verbatimSymlinks: true,
      filter: t => t !== version && path.basename(t) !== Resources.electronDefaultAppFile
    });
    await this.removeDeviceReasonsAsync();
  }

  private async removeDeviceReasonsAsync(): Promise<void> {
    const file = path.join(this.folder, Resources.electronMacBundle, ...Resources.macPlistSegments);
    if (!existsSync(file))
      return;

    const text = (await readFile(file, Resources.textEncoding)).replace(Resources.macDeviceReasonPattern, String.empty);
    if (Resources.macDeviceReasonKeys.some(t => text.includes(t)))
      throw new BuildException(Resources.formatElectronReasonsLeft(file));

    await writeFile(file, text);
  }
}
