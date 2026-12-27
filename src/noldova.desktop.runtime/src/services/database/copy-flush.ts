/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { open } from "node:fs/promises";

import "@noldova/context.core";

import { Resources } from "../../resources.js";

export class CopyFlush {
  private readonly flushAsync: () => Promise<void>;
  private readonly failures: unknown[] = [];
  private flushed: number = 0;
  private running: Promise<void> | null = null;

  public constructor(flushAsync: () => Promise<void>) {
    this.flushAsync = flushAsync;
  }

  public static async runAsync(file: string, copyAsync: (flush: CopyFlush) => Promise<void>): Promise<void> {
    const handle = await open(file, Resources.existingWriteFlag);
    const flush = new CopyFlush(() => handle.sync());
    const failures: unknown[] = [];
    for (const partAsync of [() => copyAsync(flush), () => flush.endAsync(), () => handle.close()])
      try {
        await partAsync();
      }
      catch (error) {
        failures.push(error);
      }
    if (failures.length > 0)
      throw failures[0];
  }

  public note(written: number): void {
    if (written - this.flushed < Resources.backupFlushBytes || !Object.isNull(this.running))
      return;
    this.flushed = written;
    this.running = this.startAsync();
  }

  public async endAsync(): Promise<void> {
    await this.running;
    if (this.failures.length > 0)
      throw this.failures[0];
  }

  private async startAsync(): Promise<void> {
    try {
      await this.flushAsync();
    }
    catch (error) {
      this.failures.push(error);
    }
    finally {
      this.running = null;
    }
  }
}
