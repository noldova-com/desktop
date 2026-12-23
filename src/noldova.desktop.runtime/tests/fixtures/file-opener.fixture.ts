/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { open } from "node:fs/promises";

import "@noldova/context.core";

export class FileOpenerFixture implements AsyncDisposable {
  private readonly file: string;
  private readonly opening: Promise<void>;
  private isStopped: boolean = false;
  private opens: number = 0;
  private readonly refusalList: Set<string> = new Set();

  public constructor(file: string) {
    this.file = file;
    this.opening = this.openUntilStoppedAsync();
  }

  public get hasOpened(): boolean {
    return this.opens > 0;
  }

  public get refusals(): readonly string[] {
    return [...this.refusalList];
  }

  public async stopAsync(): Promise<void> {
    this.isStopped = true;
    await this.opening;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    await this.stopAsync();
  }

  private async openUntilStoppedAsync(): Promise<void> {
    while (!this.isStopped)
      try {
        const handle = await open(this.file, "r");
        await handle.close();
        this.opens++;
      }
      catch (error) {
        this.refusalList.add(String(error));
      }
  }
}
