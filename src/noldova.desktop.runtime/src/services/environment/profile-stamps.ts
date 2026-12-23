/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import path from "node:path";

import "@noldova/context.core";

import type { IProfileWatch } from "../../interfaces/i-profile-watch.js";
import { ProfileFile } from "./profile-file.js";

export class ProfileStamps implements IProfileWatch {
  private readonly home: string;
  private readonly names: readonly string[];
  private zshFolder: string;

  public constructor(home: string, zshFolder: string | undefined, names: readonly string[]) {
    this.home = home;
    this.names = names;
    this.zshFolder = zshFolder ?? home;
  }

  public followAsync(zshFolder: string | undefined): Promise<boolean> {
    const followed = this.zshFolder;
    this.zshFolder = zshFolder ?? this.home;
    return Promise.resolve(this.zshFolder !== followed);
  }

  public async readStampAsync(): Promise<string> {
    const profiles = [...new Set([this.home, this.zshFolder])].flatMap(t => this.names.map(u => path.join(t, u)));
    const stamps = await Promise.all(profiles.map(async t => {
      const target = await ProfileFile.findTargetAsync(t);
      return [t, target, await ProfileFile.stampAsync(t)];
    }));
    return JSON.stringify(stamps);
  }

  public [Symbol.dispose](): void {
    this.zshFolder = this.home;
  }
}
