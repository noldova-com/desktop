/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { stat } from "node:fs/promises";

import "@noldova/context.core";

import type { IFolderHandle } from "../../src/interfaces/i-folder-handle.js";

export class FolderHandleFixture implements IFolderHandle {
  public static readonly USER: number = 501;

  private readonly failures: Readonly<Record<number, string>>;
  private readonly keep: (mode: number) => number;
  private place: { readonly dev: bigint; readonly ino: bigint } = { dev: 0n, ino: 0n };

  public readonly steps: string[] = [];
  public mode: number;
  public user: number = FolderHandleFixture.USER;
  public onStep: (step: number) => Promise<void> = () => Promise.resolve();

  public constructor(mode: number, failures: Readonly<Record<number, string>> = {}, keep: (mode: number) => number = t => t) {
    this.mode = mode;
    this.failures = failures;
    this.keep = keep;
  }

  public async openAsync(folder: string): Promise<this> {
    this.place = await stat(folder, { bigint: true });
    return this;
  }

  public async chmod(mode: number): Promise<void> {
    await this.takeAsync(mode.toString(8));
    this.mode = this.keep(mode);
  }

  public stat(): Promise<{ readonly dev: bigint; readonly ino: bigint; readonly mode: bigint; readonly uid: bigint }> {
    return Promise.resolve({ dev: this.place.dev, ino: this.place.ino, mode: BigInt(0o40000 | this.mode), uid: BigInt(this.user) });
  }

  public sync(): Promise<void> {
    return this.takeAsync("sync");
  }

  public close(): Promise<void> {
    this.steps.push("close");
    return Promise.resolve();
  }

  private async takeAsync(step: string): Promise<void> {
    this.steps.push(step);
    const count = this.steps.length;
    await this.onStep(count);
    const failure = this.failures[count];
    if (!Object.isUndefined(failure))
      throw new Error(failure);
  }
}
