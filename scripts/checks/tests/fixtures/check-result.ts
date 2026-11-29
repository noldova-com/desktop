/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class CheckResult {
  public readonly passed: boolean;
  public readonly output: string;

  public constructor(passed: boolean, output: string) {
    this.passed = passed;
    this.output = output;
  }
}
