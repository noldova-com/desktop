/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";

import "@noldova/context.core";
import { ExceptionOptions } from "@noldova/context.exceptions";
import { JsonReader } from "@noldova/context.json";

import { BuildException } from "../../exceptions/build.exception.ts";
import type { NamedEngine } from "../../models/packages/named-engine.ts";
import { RootManifest } from "../../models/packages/root-manifest.ts";
import { Resources } from "../../resources.ts";
import { FileErrors } from "../files/file-errors.ts";
import { TextFile } from "../files/text-file.ts";

export class EngineSelection {
  private readonly root: string;

  public readonly platform: string;
  public readonly architecture: string;
  public readonly named: NamedEngine | null;

  private constructor(root: string, platform: string, architecture: string, named: NamedEngine | null) {
    this.root = root;
    this.platform = platform;
    this.architecture = architecture;
    this.named = named;
  }

  public static async readAsync(root: string, platform: string, architecture: string): Promise<EngineSelection> {
    const selection = new EngineSelection(root, platform, architecture, await RootManifest.readNamedEngineAsync(root));
    if (!Object.isNull(selection.named)) {
      selection.named.findChecksum(selection.target);
      const pinned = await selection.readPinnedVersionAsync();
      if (EngineSelection.majorOf(selection.named.version) !== EngineSelection.majorOf(pinned))
        throw new BuildException(Resources.formatEngineMajorDiffers(selection.named.version, pinned));
    }
    return selection;
  }

  public get target(): string {
    return Resources.formatTargetId(this.platform, this.architecture);
  }

  public get record(): string {
    return Object.isNull(this.named) ? String.empty
      : Resources.formatJsonFile({ version: this.named.version, target: this.target, sha256: this.named.findChecksum(this.target) });
  }

  public get location(): string {
    return Object.isNull(this.named) ? path.join(this.root, ...Resources.electronPackageSegments)
      : path.join(this.root, ...Resources.namedEnginesSegments, Resources.formatNamedEngineFolder(this.named.version, this.target, this.named.findChecksum(this.target)));
  }

  public get distribution(): string {
    return path.join(this.location, Resources.electronDistributionFolder);
  }

  public get program(): string {
    return String(Resources.enginePrograms.get(this.platform));
  }

  public readVersionAsync(): Promise<string> {
    return Object.isNull(this.named) ? this.readPinnedVersionAsync() : Promise.resolve(this.named.version);
  }

  public async isNamedInstalledAsync(): Promise<boolean> {
    if ((await EngineSelection.listAsync(this.location)).length === 0)
      return false;
    const record = await TextFile.readAsync(path.join(this.location, Resources.namedEngineRecordFile)).catch(() => null);
    if (record !== this.record)
      throw new BuildException(Resources.formatNamedEngineRecordWrong(this.location));
    const program = path.join(this.distribution, this.program);
    if (!existsSync(program))
      throw new BuildException(Resources.formatNamedEngineIncomplete(this.location, program));
    return true;
  }

  private async readPinnedVersionAsync(): Promise<string> {
    const manifest = path.join(this.root, ...Resources.electronManifestSegments);
    const text = await TextFile.readAsync(manifest);
    try {
      return JsonReader.parse(text).readString(Resources.manifestVersionField);
    }
    catch (error) {
      throw new BuildException(Resources.formatElectronVersionMissing(manifest), new ExceptionOptions(error));
    }
  }

  private static async listAsync(folder: string): Promise<readonly string[]> {
    try {
      return await readdir(folder);
    }
    catch (error) {
      if (!FileErrors.isMissing(error))
        throw error;
      return [];
    }
  }

  private static majorOf(version: string): string {
    return version.slice(0, version.indexOf(Resources.versionSeparator));
  }
}
