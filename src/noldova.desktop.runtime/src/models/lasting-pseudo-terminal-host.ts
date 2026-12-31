/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class LastingPseudoTerminalHost {
  public readonly id: string;
  public readonly runtimeRuns: number;

  public constructor(id: string, runtimeRuns: number) {
    this.id = id;
    this.runtimeRuns = runtimeRuns;
  }
}
