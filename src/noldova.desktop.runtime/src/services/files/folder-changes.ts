/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type FSWatcher, statSync, watch } from "node:fs";

import "@noldova/context.core";

import { Resources } from "../../resources.js";
import { FolderStamp } from "./folder-stamp.js";

export class FolderChanges implements Disposable {
  private readonly folder: string;
  private readonly onChange: () => void;
  private readonly onFail: (error: unknown) => void;
  private watcher: FSWatcher | null = null;
  private check: NodeJS.Timeout | undefined;
  private stamp: string | null = null;
  private isReading: boolean = false;
  private hasEnded: boolean = false;

  private constructor(folder: string, onChange: () => void, onFail: (error: unknown) => void) {
    this.folder = folder;
    this.onChange = onChange;
    this.onFail = onFail;
  }

  public static follow(folder: string, onChange: () => void, onFail: (error: unknown) => void, platform: string): Disposable {
    const changes = new FolderChanges(folder, onChange, onFail);
    if (platform === Resources.macPlatform)
      changes.startChecks();
    else
      changes.startWatch();
    return changes;
  }

  public [Symbol.dispose](): void {
    this.hasEnded = true;
    clearInterval(this.check);
    this.watcher?.close();
    this.watcher = null;
  }

  private startWatch(): void {
    this.watcher = watch(this.folder, { persistent: false }, () => this.onChange());
    this.watcher.once(Resources.errorEvent, (error: Error) => this.fail(error));
  }

  private startChecks(): void {
    statSync(this.folder);
    this.stamp = FolderStamp.read(this.folder);
    this.check = setInterval(() => void this.compareAsync(), Resources.folderCheckInterval).unref();
  }

  private async compareAsync(): Promise<void> {
    if (this.isReading)
      return;
    this.isReading = true;
    try {
      const stamp = await FolderStamp.readAsync(this.folder);
      if (this.hasEnded || stamp === this.stamp)
        return;
      this.stamp = stamp;
    }
    catch (error) {
      this.fail(error);
      return;
    }
    finally {
      this.isReading = false;
    }
    this.onChange();
  }

  private fail(error: unknown): void {
    if (this.hasEnded)
      return;
    this[Symbol.dispose]();
    this.onFail(error);
  }
}
