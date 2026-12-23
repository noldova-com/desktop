/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { FolderWatch } from "../../src/services/files/folder-watch.js";

export class PassedWaitsFixture implements Disposable {
  private readonly now: () => number = Date.now;
  private readonly started: number = Date.now();
  private readonly wait: FolderWatch["waitAsync"] = FolderWatch.prototype.waitAsync;
  private passed: number = 0;

  public constructor(act: (passed: number) => Promise<void> = () => Promise.resolve()) {
    Date.now = () => this.now() + this.passed;
    const pass = async (watch: FolderWatch, timeout: number, isDone: () => boolean): Promise<boolean> => {
      await act(this.passed);
      this.passed += timeout;
      return await this.wait.call(watch, 0, isDone);
    };
    FolderWatch.prototype.waitAsync = function (this: FolderWatch, timeout: number, isDone: () => boolean): Promise<boolean> {
      return pass(this, timeout, isDone);
    };
  }

  public get elapsed(): number {
    return Date.now() - this.started;
  }

  public [Symbol.dispose](): void {
    FolderWatch.prototype.waitAsync = this.wait;
    Date.now = this.now;
  }
}
