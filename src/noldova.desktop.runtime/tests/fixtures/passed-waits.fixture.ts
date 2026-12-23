/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { FolderWatch } from "../../src/services/files/folder-watch.js";

export class PassedWaitsFixture implements Disposable {
  private static readonly READS_PER_WAIT: number = 1_000;

  private readonly now: () => number = Date.now;
  private readonly wait: FolderWatch["waitAsync"] = FolderWatch.prototype.waitAsync;
  private readonly waits: number[] = [];
  private reads: number = 0;

  public readonly started: number = Date.now();

  public constructor(act: (passed: number) => Promise<void> = () => Promise.resolve()) {
    Date.now = () => {
      this.reads += 1;
      if (this.reads > PassedWaitsFixture.READS_PER_WAIT)
        throw new RangeError(`The time was read ${PassedWaitsFixture.READS_PER_WAIT} times without a wait.`);
      return this.started + this.passed;
    };
    const pass = async (watch: FolderWatch, timeout: number, isDone: () => boolean): Promise<boolean> => {
      await act(this.passed);
      this.waits.push(Math.ceil(timeout));
      this.reads = 0;
      return await this.wait.call(watch, 0, isDone);
    };
    FolderWatch.prototype.waitAsync = function (this: FolderWatch, timeout: number, isDone: () => boolean): Promise<boolean> {
      return pass(this, timeout, isDone);
    };
  }

  public get asked(): string {
    return this.waits.join();
  }

  public get passed(): number {
    return this.waits.reduce((total, t) => total + t, 0);
  }

  public [Symbol.dispose](): void {
    FolderWatch.prototype.waitAsync = this.wait;
    Date.now = this.now;
  }
}
