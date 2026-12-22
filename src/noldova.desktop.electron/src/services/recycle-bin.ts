/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { win32 } from "node:path";

import "@noldova/context.core";

import { ProgramException } from "../exceptions/program.exception.js";
import type { IDiskFiles } from "../interfaces/i-disk-files.js";
import type { IDiskFileStatus } from "../interfaces/i-disk-file-status.js";
import type { IProgramHost } from "../interfaces/i-program-host.js";
import { Resources } from "../resources.js";

export class RecycleBin {
  private readonly programs: Pick<IProgramHost, "runAsync">;
  private readonly environment: NodeJS.ProcessEnv;
  private readonly files: IDiskFiles;

  public constructor(programs: Pick<IProgramHost, "runAsync">, environment: NodeJS.ProcessEnv, files: IDiskFiles) {
    this.programs = programs;
    this.environment = environment;
    this.files = files;
  }

  public async takesAsync(item: string, status: IDiskFileStatus): Promise<boolean> {
    const drive = win32.parse(item).root;
    if ((await this.files.lstat(drive)).dev !== status.dev)
      return false;
    const [limit, policies] = await Promise.all([this.readLimitAsync(drive), Promise.all(Resources.recycleBinPolicyKeys.map(t => this.queryAsync(t)))]);
    return !Object.isNull(limit) && !policies.some(t => Resources.recycleBinPolicyPattern.test(t)) && (!status.isFile() || status.size <= limit);
  }

  private async readLimitAsync(drive: string): Promise<number | null> {
    const [volume, settings] = await Promise.all([this.runAsync(Resources.volumeProgram, drive, Resources.volumeNameOption),
      this.queryAsync(Resources.recycleBinKey, Resources.registrySubkeysOption)]);
    const id = Resources.volumeIdPattern.exec(volume)?.[0].toLowerCase();
    if (Object.isUndefined(id))
      return null;
    const own = settings.split(Resources.registryKeyStartPattern).find(t => t.split(Resources.lineEndPattern, 1).join().trim().toLowerCase().endsWith(id));
    if (Object.isUndefined(own))
      return await this.readSmallestLimitAsync(drive);
    const size = Resources.recycleBinSizePattern.exec(own)?.[1];
    return Object.isUndefined(size) || !Resources.recycleBinKeepsPattern.test(own) ? null : Number(size) * Resources.bytesPerMebibyte;
  }

  private async readSmallestLimitAsync(drive: string): Promise<number | null> {
    const kind = await this.runAsync(Resources.powerShellProgram, ...Resources.powerShellOptions, Resources.formatDriveKindCommand(drive));
    if (kind.trim() !== Resources.fixedDriveKind)
      return null;
    const space = await this.files.statfs(drive);
    return Math.floor(space.bsize * space.blocks * Resources.recycleBinSmallestShare);
  }

  private async queryAsync(key: string, ...options: readonly string[]): Promise<string> {
    try {
      return await this.runAsync(Resources.registryProgram, Resources.registryQuery, key, ...options);
    }
    catch (error) {
      const cause = error instanceof ProgramException ? error.cause : null;
      if (cause instanceof Error && Resources.errorCodeField in cause && cause[Resources.errorCodeField] === Resources.registryKeyMissingExitCode)
        return String.empty;
      throw error;
    }
  }

  private runAsync(program: string, ...programArguments: readonly string[]): Promise<string> {
    const root = this.environment[Resources.systemRootVariable] ?? Resources.defaultSystemRoot;
    return this.programs.runAsync(win32.join(root, Resources.systemProgramsFolder, program), programArguments, this.environment);
  }
}
