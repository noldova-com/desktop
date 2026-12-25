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
  public readonly writeFailures: Map<string, Error> = new Map<string, Error>();

  public findHolderAsync(profile: string): Promise<ProfileHolder> {
    this.calls.push(`find ${profile}`);
    return Promise.resolve(this.holder);
  }

  public createAsync(profile: string): Promise<void> {
    this.calls.push(`create ${profile}`);
    return Promise.resolve();
  }

  public tryWritingAsync(folder: string): Promise<void> {
    this.calls.push(`write ${folder}`);
    const failure = this.writeFailures.get(folder);
    return failure === undefined ? Promise.resolve() : Promise.reject(failure);
  }

  public readFreeBytesAsync(folder: string): Promise<number> {
    this.calls.push(`free ${folder}`);
    return Promise.resolve(this.freeBytes);
  }

  public removeAsync(folder: string): Promise<void> {
    this.calls.push(`remove ${folder}`);
    return Promise.resolve();
  }
}
