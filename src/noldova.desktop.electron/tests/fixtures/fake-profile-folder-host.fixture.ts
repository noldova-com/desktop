/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { ProfileHolder, type IProfileFolderHost } from "@noldova/desktop.electron";

export class FakeProfileFolderHost implements IProfileFolderHost {
  public readonly calls: string[] = [];
  public freeBytes: number = 0;
  public holder: ProfileHolder = ProfileHolder.OtherInstance;
  public writeFailure: Error | null = null;

  public findHolderAsync(profile: string): Promise<ProfileHolder> {
    this.calls.push(`find ${profile}`);
    return Promise.resolve(this.holder);
  }

  public tryWritingAsync(profile: string): Promise<void> {
    this.calls.push(`write ${profile}`);
    return Object.isNull(this.writeFailure) ? Promise.resolve() : Promise.reject(this.writeFailure);
  }

  public readFreeBytesAsync(profile: string): Promise<number> {
    this.calls.push(`free ${profile}`);
    return Promise.resolve(this.freeBytes);
  }

  public removeAsync(folder: string): Promise<void> {
    this.calls.push(`remove ${folder}`);
    return Promise.resolve();
  }
}
