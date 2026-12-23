/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { mock } from "node:test";

import { FolderStamp } from "../../src/services/files/folder-stamp.js";

export class FolderStampsFixture implements Disposable {
  private readonly restore: () => void;
  private readonly settling: Promise<void>[] = [];

  public readonly ends: string[] = [];

  public constructor() {
    const readAsync = FolderStamp.readAsync.bind(FolderStamp);
    const patch = mock.method(FolderStamp, "readAsync", (folder: string) => {
      const reading = readAsync(folder);
      this.settling.push(this.noteAsync(reading));
      return reading;
    });
    this.restore = () => patch.mock.restore();
  }

  public async settledAsync(): Promise<void> {
    await Promise.all(this.settling);
  }

  public [Symbol.dispose](): void {
    this.restore();
  }

  private async noteAsync(reading: Promise<string | null>): Promise<void> {
    try {
      await reading;
      this.ends.push("read");
    }
    catch {
      this.ends.push("failed");
    }
  }
}
