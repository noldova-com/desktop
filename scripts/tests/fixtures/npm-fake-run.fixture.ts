/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class NpmFakeRun {
  public readonly status: number;
  public readonly lines: readonly string[];

  public constructor(status: number, lines: readonly string[]) {
    this.status = status;
    this.lines = lines;
  }
}
