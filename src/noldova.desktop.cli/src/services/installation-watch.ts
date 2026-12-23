/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";
import { FolderChanges } from "@noldova/desktop.runtime";

import { Resources } from "../resources.js";

export class InstallationWatch implements Disposable {
  private readonly folder: string;
  private readonly log: (text: string) => void;
  private readonly checkInterval: number;
  private changes: Disposable | null = null;
  private failure: string | null = null;
  private isLogged: boolean = false;
  private isChanged: boolean = false;
  private wake: (() => void) | null = null;

  public constructor(folder: string, log: (text: string) => void, platform: string, checkInterval: number = Resources.updateCheckInterval) {
    this.folder = folder;
    this.log = log;
    this.checkInterval = checkInterval;
    try {
      this.changes = FolderChanges.follow(folder, () => this.signal(), t => this.fail(t), platform);
    }
    catch (error) {
      this.failure = String(error);
    }
  }

  public async waitAsync(timeout: number): Promise<void> {
    this.report();
    let timer: NodeJS.Timeout | undefined;
    try {
      await new Promise<void>(t => {
        this.wake = t;
        if (this.isChanged) {
          t();
          return;
        }
        timer = setTimeout(t, Math.max(Math.min(timeout, this.checkInterval), 0));
      });
    }
    finally {
      clearTimeout(timer);
      this.wake = null;
    }
    this.isChanged = false;
    this.report();
  }

  public [Symbol.dispose](): void {
    this.changes?.[Symbol.dispose]();
    this.changes = null;
  }

  private signal(): void {
    this.isChanged = true;
    this.wake?.();
  }

  private fail(error: unknown): void {
    this[Symbol.dispose]();
    this.failure = String(error);
    this.wake?.();
  }

  private report(): void {
    if (Object.isNull(this.failure) || this.isLogged)
      return;
    this.isLogged = true;
    this.log(Resources.formatInstallationUnwatched(this.folder, this.checkInterval, this.failure));
  }
}
