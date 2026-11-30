/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";

export class PostinstallRunFixture {
  private readonly script: string;
  private readonly volume: string;

  public constructor(script: string, volume: string) {
    this.script = script;
    this.volume = volume;
  }

  public async runAsync(): Promise<string> {
    return (await promisify(execFile)("/bin/sh", [this.script, "package.pkg", "/Applications", `${this.volume}/`])).stdout;
  }
}
