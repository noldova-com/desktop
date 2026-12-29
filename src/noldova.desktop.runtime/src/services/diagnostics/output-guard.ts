/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { Writable } from "node:stream";

import { Resources } from "../../resources.js";

export class OutputGuard {
  public static protect(output: Writable): void {
    output.on(Resources.errorEvent, () => OutputGuard.silence(output));
  }

  private static silence(output: Writable): void {
    output._write = (_chunk, _encoding, done) => done();
    output._writev = (_chunks, done) => done();
  }
}
