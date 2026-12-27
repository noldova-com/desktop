/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class FailedStep {
  public readonly index: number;
  public readonly error: unknown;

  public constructor(index: number, error: unknown) {
    this.index = index;
    this.error = error;
  }
}
