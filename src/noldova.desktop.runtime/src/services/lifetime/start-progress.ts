/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { randomUUID } from "node:crypto";
import { writeFileSync } from "node:fs";
import { lstat, readdir, rename, rm } from "node:fs/promises";
import path from "node:path";
import type { Writable } from "node:stream";

import "@noldova/context.core";

import { SystemErrorCode } from "../../models/system-error-code.js";
import { Resources } from "../../resources.js";

export class StartProgress {
  public static readonly none: StartProgress = new StartProgress(null);

  private readonly diagnostics: Writable;
  private readonly interval: number;
  private count: number = 0;
  private written: number = Number.NEGATIVE_INFINITY;
  private isEnded: boolean = false;
  private activity: string = String.empty;
  private isUnmeasured: boolean = false;

  public readonly file: string | null;

  public constructor(file: string | null, diagnostics: Writable = process.stderr, interval: number = Resources.startProgressInterval) {
    this.file = file;
    this.diagnostics = diagnostics;
    this.interval = interval;
  }

  public async clearAsync(): Promise<void> {
    if (Object.isNull(this.file))
      return;
    await this.retireAsync(this.file);
    const directory = path.dirname(this.file);
    const name = path.basename(this.file);
    try {
      for (const entry of await readdir(directory))
        if (entry.startsWith(name) && Resources.permitSuffixPattern.test(entry.slice(name.length)))
          await this.removeAsync(path.join(directory, entry));
    }
    catch (error) {
      this.diagnostics.write(Resources.formatStartProgressNotWritten(this.file, String(error)));
    }
  }

  public report(activity: string = String.empty): void {
    if (Object.isNull(this.file) || this.isEnded)
      return;
    this.count++;
    const now = Date.now();
    if (activity !== this.activity || this.isUnmeasured || now - this.written >= this.interval)
      this.write(this.file, Resources.formatStartProgress(process.pid, this.count), now, false, activity);
  }

  public reportUnmeasured(activity: string = String.empty): void {
    if (Object.isNull(this.file) || this.isEnded)
      return;
    this.count++;
    this.write(this.file, Resources.formatUnmeasuredStartProgress(process.pid, this.count, Resources.unmeasuredStepLimit), Date.now(), true, activity);
  }

  public async reportWhileAsync(activity: string, action: () => Promise<void>): Promise<void> {
    this.report(activity);
    const timer = setInterval(() => this.report(activity), this.interval);
    try {
      await action();
    }
    finally {
      clearInterval(timer);
      this.report();
    }
  }

  public async endAsync(): Promise<void> {
    if (Object.isNull(this.file) || this.isEnded)
      return;
    this.isEnded = true;
    await this.retireAsync(this.file);
  }

  private async retireAsync(file: string): Promise<void> {
    const retired = `${file}.${randomUUID()}`;
    try {
      if ((await lstat(file)).isDirectory()) {
        this.diagnostics.write(Resources.formatStartProgressNotWritten(file, Resources.startProgressIsFolder));
        return;
      }
      await rename(file, retired);
      await rm(retired, { force: true });
    }
    catch (error) {
      if (!SystemErrorCode.isAny(error, Resources.missingPathCodes))
        this.diagnostics.write(Resources.formatStartProgressNotWritten(file, String(error)));
    }
  }

  private async removeAsync(file: string): Promise<void> {
    try {
      await rm(file, { force: true });
    }
    catch (error) {
      this.diagnostics.write(Resources.formatStartProgressNotWritten(file, String(error)));
    }
  }

  private write(file: string, text: string, now: number, isUnmeasured: boolean, activity: string): void {
    this.activity = activity;
    this.written = now;
    this.isUnmeasured = isUnmeasured;
    try {
      writeFileSync(file, activity === String.empty ? text : `${text} ${activity}`, { mode: Resources.privateFileMode });
    }
    catch (error) {
      this.diagnostics.write(Resources.formatStartProgressNotWritten(file, String(error)));
    }
  }
}
