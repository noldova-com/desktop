/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { copyFile } from "node:fs/promises";
import { mock } from "node:test";

import "@noldova/context.core";

import { FileClone } from "../../src/services/files/file-clone.js";

export class FileCloneFixture implements Disposable {
  private readonly restore: () => void;

  public readonly clones: string[] = [];

  public constructor(isSupported: boolean = true, failure: Error | null = null) {
    const cloning = mock.method(FileClone.prototype, "cloneAsync", async (file: string, target: string): Promise<boolean> => {
      this.clones.push(`${file} > ${target}`);
      if (!Object.isNull(failure))
        throw failure;
      if (isSupported)
        await copyFile(file, target);
      return isSupported;
    });
    this.restore = () => cloning.mock.restore();
  }

  public [Symbol.dispose](): void {
    this.restore();
  }
}
