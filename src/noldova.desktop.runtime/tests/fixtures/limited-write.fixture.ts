/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type FileHandle, open } from "node:fs/promises";

export class LimitedWriteFixture implements Disposable {
  private readonly handles: FileHandle;
  private readonly write: FileHandle["write"];

  private constructor(handles: FileHandle, limits: readonly number[]) {
    this.handles = handles;
    this.write = handles.write;
    const { write } = this;
    const left = [...limits];
    Object.assign(handles, {
      write(this: FileHandle, bytes: Uint8Array, offset: number, length: number, position: number) {
        return Reflect.apply(write, this, [bytes, offset, Math.min(length, left.shift() ?? length), position]);
      }
    });
  }

  public static async createAsync(probe: string, limits: readonly number[]): Promise<LimitedWriteFixture> {
    const handle = await open(probe, "w");
    try {
      return new LimitedWriteFixture(Object.getPrototypeOf(handle), limits);
    }
    finally {
      await handle.close();
    }
  }

  public [Symbol.dispose](): void {
    this.handles.write = this.write;
  }
}
