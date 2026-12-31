/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type FileHandle, open } from "node:fs/promises";

export class FailedSyncFixture implements Disposable {
  private readonly handles: FileHandle;
  private readonly sync: FileHandle["sync"];

  public count: number = 0;

  private constructor(handles: FileHandle, failure: string) {
    this.handles = handles;
    this.sync = handles.sync;
    handles.sync = () => {
      this.count++;
      return Promise.reject(new Error(failure));
    };
  }

  public static async createAsync(probe: string, failure: string): Promise<FailedSyncFixture> {
    const handle = await open(probe, "w");
    try {
      return new FailedSyncFixture(Object.getPrototypeOf(handle), failure);
    }
    finally {
      await handle.close();
    }
  }

  public [Symbol.dispose](): void {
    this.handles.sync = this.sync;
  }
}
