/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { basename, dirname, join } from "node:path";

import type { IUpdater } from "@noldova/desktop.electron";

export class FakeUpdater implements IUpdater {
  public static readonly FILE: string = "/cache/noldova-desktop-updater-0123456789abcdef/pending/Noldova Desktop Sample-linux-x64.AppImage";

  public readonly packagePath: string;
  public readonly heldPath: string;
  public readonly formatted: string[] = [];
  public readonly downloadedVersions: string[] = [];
  public readonly dropped: string[] = [];
  public downloadedFile: string | null = null;
  public signature: string | null = null;
  public checks: number = 0;
  public cancels: number = 0;
  public downloads: number = 0;
  public check: () => Promise<string | null> = () => Promise.resolve(null);
  public download: (onProgress: (percent: number) => void) => Promise<string>;

  public constructor(packagePath: string = FakeUpdater.FILE) {
    this.packagePath = packagePath;
    this.heldPath = join(dirname(dirname(packagePath)), "ready", basename(packagePath));
    this.download = () => Promise.resolve(packagePath);
  }

  public checkAsync(): Promise<string | null> {
    this.checks++;
    return this.check();
  }

  public downloadAsync(version: string, onProgress: (percent: number) => void): Promise<string> {
    this.downloads++;
    this.downloadedVersions.push(version);
    return this.download(onProgress);
  }

  public formatPackagePath(version: string): string {
    this.formatted.push(version);
    return this.packagePath;
  }

  public formatHeldPath(_version: string): string {
    return this.heldPath;
  }

  public holdAsync(_version: string, _file: string): Promise<string> {
    return Promise.resolve(this.heldPath);
  }

  public dropHeldAsync(): Promise<void> {
    return Promise.resolve();
  }

  public dropPackageAsync(version: string): Promise<void> {
    this.dropped.push(version);
    return Promise.resolve();
  }

  public readSignature(file: string): string | null {
    return file === this.packagePath ? this.signature : null;
  }

  public cancel(): void {
    this.cancels++;
  }
}
