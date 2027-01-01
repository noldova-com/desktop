/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { rename, rm, rmdir, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";
import timers from "node:timers/promises";

import "@noldova/context.core";

import { BuildException } from "../../exceptions/build.exception.ts";
import type { NamedEngine } from "../../models/packages/named-engine.ts";
import { Resources } from "../../resources.ts";
import { FileErrors } from "../files/file-errors.ts";
import { FolderCreation } from "../files/folder-creation.ts";
import { TextFile } from "../files/text-file.ts";
import { EngineLicenses } from "../packaging/engine-licenses.ts";
import { PackagedArchitecture } from "../packaging/packaged-architecture.ts";
import { EngineArchive } from "./engine-archive.ts";
import { EngineDownload } from "./engine-download.ts";
import type { EngineSelection } from "./engine-selection.ts";

export class NamedEngineInstall {
  private readonly selection: EngineSelection;
  private readonly download: typeof fetch;
  private readonly move: typeof rename;

  public constructor(selection: EngineSelection, download: typeof fetch = fetch, move: typeof rename = rename) {
    this.selection = selection;
    this.download = download;
    this.move = move;
  }

  public async runAsync(output: Writable): Promise<void> {
    const { named, target, location } = this.selection;
    if (Object.isNull(named) || await this.selection.isNamedInstalledAsync())
      return;

    output.write(Resources.formatNamedEngineInstalling(named.version, target));
    const data = await new EngineDownload(named.formatAddress(target), named.findChecksum(target), this.download).runAsync(output);
    const parent = path.dirname(location);
    await FolderCreation.createAsync(parent);
    const added = await FolderCreation.createTemporaryAsync(Resources.namedEngineTemporaryPrefix, parent);
    try {
      const archive = path.join(added, Resources.namedEngineArchiveFile);
      await writeFile(archive, data);
      const distribution = path.join(added, Resources.electronDistributionFolder);
      await EngineArchive.unpackAsync(archive, distribution);
      await rm(archive);
      await this.verifyAsync(distribution, named);
      await writeFile(path.join(added, Resources.namedEngineRecordFile), this.selection.record);
      await this.publishAsync(added);
    }
    finally {
      await rm(added, { recursive: true, force: true, maxRetries: Resources.removeRetries, retryDelay: Resources.removeRetryDelay });
    }
  }

  private async verifyAsync(distribution: string, named: NamedEngine): Promise<void> {
    const found = (await TextFile.readAsync(path.join(distribution, Resources.electronVersionFile)).catch(() => String.empty)).trim();
    if (found !== named.version)
      throw new BuildException(Resources.formatNamedEngineVersionWrong(named.version, found));
    const platform = String(Resources.packagePlatforms.get(this.selection.platform));
    await PackagedArchitecture.verifySystemAsync(distribution, platform);
    await PackagedArchitecture.verifyAsync(distribution, this.selection.architecture, platform);
    await EngineLicenses.verifySourceAsync(distribution);
  }

  private async publishAsync(added: string): Promise<void> {
    for (const pause of Resources.namedEngineMovePauses) {
      await rmdir(this.selection.location).catch(() => undefined);
      try {
        await this.move(added, this.selection.location);
        return;
      }
      catch (error) {
        if (await this.selection.isNamedInstalledAsync())
          return;
        if (!FileErrors.isHeld(error))
          throw error;
        await timers.setTimeout(pause);
      }
    }
    throw new BuildException(Resources.formatNamedEngineHeld(this.selection.location));
  }
}
