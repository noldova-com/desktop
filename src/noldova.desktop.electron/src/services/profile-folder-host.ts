/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomBytes, randomUUID } from "node:crypto";
import { once } from "node:events";
import { mkdir, open, readlink, rm, stat, statfs, writeFile } from "node:fs/promises";
import { connect } from "node:net";
import { dirname, join } from "node:path";

import "@noldova/context.core";

import { ProfileHolder } from "../enums/profile-holder.js";
import type { IProfileFolderHost } from "../interfaces/i-profile-folder-host.js";
import type { IProfileLockFiles } from "../interfaces/i-profile-lock-files.js";
import { ErrorCode } from "../models/error-code.js";
import { Resources } from "../resources.js";

export class ProfileFolderHost implements IProfileFolderHost {
  private readonly locks: IProfileLockFiles;
  private readonly platform: string;

  public constructor(platform: string, locks: IProfileLockFiles = { open, readlink }) {
    this.locks = locks;
    this.platform = platform;
  }

  public async findHolderAsync(profile: string): Promise<ProfileHolder> {
    try {
      return this.platform === Resources.windowsPlatform ? await this.openLockAsync(profile) : await this.callHolderAsync(profile);
    }
    catch (error) {
      if (ErrorCode.isOneOf(error, Resources.profileHeldCodes))
        return ProfileHolder.OtherInstance;
      return ErrorCode.isOneOf(error, Resources.profileFreeCodes) ? ProfileHolder.None : ProfileHolder.Unknown;
    }
  }

  public async createAsync(profile: string): Promise<void> {
    await mkdir(profile, { recursive: true, mode: Resources.stagedFolderMode });
  }

  public async tryWritingAsync(folder: string): Promise<void> {
    const file = join(folder, Resources.formatProfileTestName(randomUUID()));
    try {
      await writeFile(file, randomBytes(Resources.bytesPerMebibyte), { flag: Resources.createOnlyFlag, mode: Resources.stagedFileMode, flush: true });
    }
    finally {
      await this.removeAsync(file);
    }
  }

  public async readFreeBytesAsync(folder: string): Promise<number> {
    const { bavail, bsize } = await statfs(await ProfileFolderHost.findExistingAsync(folder));
    return bavail * bsize;
  }

  public async removeAsync(folder: string): Promise<void> {
    await Promise.allSettled([rm(folder, { recursive: true, force: true })]);
  }

  private async openLockAsync(profile: string): Promise<ProfileHolder> {
    const file = await this.locks.open(join(profile, Resources.windowsProfileLockFile), Resources.readWriteFlag);
    await file.close();
    return ProfileHolder.None;
  }

  private async callHolderAsync(profile: string): Promise<ProfileHolder> {
    const socket = connect(await this.locks.readlink(join(profile, Resources.profileSocketLink)));
    try {
      await once(socket, Resources.connectEvent);
      return ProfileHolder.OtherInstance;
    }
    finally {
      socket.destroy();
    }
  }

  private static findExistingAsync(folder: string): Promise<string> {
    const parent = dirname(folder);
    return parent === folder ? Promise.resolve(folder) : stat(folder).then(() => folder, () => ProfileFolderHost.findExistingAsync(parent));
  }
}
