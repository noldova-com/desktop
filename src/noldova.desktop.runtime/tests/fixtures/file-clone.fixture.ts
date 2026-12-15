/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFileSync } from "node:child_process";
import { mock } from "node:test";

import "@noldova/context.core";

import { FileClone } from "../../src/services/files/file-clone.js";

export class FileCloneFixture implements Disposable {
  private static readonly COPY: string = "const fs = require('node:fs'); fs.copyFileSync(process.argv[1], process.argv[2], fs.constants.COPYFILE_EXCL); fs.chmodSync(process.argv[2], 0o600)";

  private readonly restore: () => void;

  public readonly clones: string[] = [];

  public constructor(isSupported: boolean = true, failure: Error | null = null) {
    const cloning = mock.method(FileClone.prototype, "clone", (file: string, target: string): boolean => {
      this.clones.push(`${file} > ${target}`);
      if (!Object.isNull(failure))
        throw failure;
      if (isSupported)
        execFileSync(process.execPath, ["-e", FileCloneFixture.COPY, file, target]);
      return isSupported;
    });
    this.restore = () => cloning.mock.restore();
  }

  public [Symbol.dispose](): void {
    this.restore();
  }
}
