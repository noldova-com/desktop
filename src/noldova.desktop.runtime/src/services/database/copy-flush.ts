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
  private steps: number = 0;
  private running: Promise<void> | null = null;

  public constructor(flushAsync: () => Promise<void>) {
    this.flushAsync = flushAsync;
  }

  public static async runAsync(file: string, copyAsync: (step: () => void) => Promise<void>): Promise<void> {
    const handle = await open(file, Resources.existingWriteFlag);
    try {
      const flush = new CopyFlush(() => handle.sync());
      try {
        await copyAsync(() => flush.step());
      }
      finally {
        await flush.waitAsync();
      }
      flush.requireFlushed();
    }
    finally {
      await handle.close();
    }
  }

  public step(): void {
    this.steps += 1;
    if (this.steps < Resources.backupStepsPerFlush || !Object.isNull(this.running))
      return;
    this.steps = 0;
    this.running = this.startAsync();
  }

  public async waitAsync(): Promise<void> {
    await this.running;
  }

  public requireFlushed(): void {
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
