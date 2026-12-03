/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WrittenStartupPhase {
  public readonly phase: string;
  public readonly at: number;

  public constructor(phase: string, at: number) {
    this.phase = phase;
    this.at = at;
  }
}
