/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { writeFileSync } from "node:fs";
import { rm } from "node:fs/promises";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { Resources } from "../../resources.js";

export class StartProgress {
  public static readonly none: StartProgress = new StartProgress(null);

  private readonly diagnostics: Writable;
  private readonly interval: number;
  private count: number = 0;
  private written: number = Number.NEGATIVE_INFINITY;
  private isEnded: boolean = false;

  public readonly file: string | null;

  public constructor(file: string | null, diagnostics: Writable = process.stderr, interval: number = Resources.startProgressInterval) {
    this.file = file;
    this.diagnostics = diagnostics;
    this.interval = interval;
  }

  public report(): void {
    if (Object.isNull(this.file) || this.isEnded)
      return;
    this.count++;
    const now = Date.now();
    if (now - this.written < this.interval)
      return;
    this.written = now;
    try {
      writeFileSync(this.file, Resources.formatStartProgress(process.pid, this.count), { mode: Resources.privateFileMode });
    }
    catch (error) {
      this.diagnostics.write(Resources.formatStartProgressNotWritten(this.file, String(error)));
    }
  }

  public async endAsync(): Promise<void> {
    if (Object.isNull(this.file) || this.isEnded)
      return;
    this.isEnded = true;
    try {
      await rm(this.file, { force: true });
    }
    catch (error) {
      this.diagnostics.write(Resources.formatStartProgressNotWritten(this.file, String(error)));
    }
  }
}
