/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFileSync } from "node:child_process";
import { statSync } from "node:fs";
import path from "node:path";
import { mock } from "node:test";

import "@noldova/context.core";

import { FileClone } from "../../src/services/files/file-clone.js";

export class FileCloneFixture implements Disposable {
  private static readonly COPY: string = "require('node:fs').copyFileSync(process.argv[1], process.argv[2])";

  private readonly restore: () => void;

  public readonly clones: string[] = [];
  public readonly folderModes: string[] = [];

  public constructor(isSupported: boolean = true, failure: Error | null = null, isOffered: boolean = true) {
    const cloning = mock.method(FileClone.prototype, "clone", (file: string, target: string): boolean => {
      this.clones.push(`${file} > ${target}`);
      this.folderModes.push((statSync(path.dirname(target)).mode & 0o777).toString(8));
      if (isSupported)
        execFileSync(process.execPath, ["-e", FileCloneFixture.COPY, file, target]);
      if (!Object.isNull(failure))
        throw failure;
      return isSupported;
    });
    const supporting = mock.getter(FileClone.prototype, "isSupported", () => isOffered);
    this.restore = () => {
      supporting.mock.restore();
      cloning.mock.restore();
    };
  }

  public [Symbol.dispose](): void {
    this.restore();
  }
}
