/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ISmokeCopy } from "../../src/interfaces/i-smoke-copy.js";

export class CountedSmokeCopyFixture implements ISmokeCopy {
  public readonly items: readonly string[] = ["extraction"];
  public checks: number = 0;
  private readonly presentChecks: number;

  public constructor(presentChecks: number) {
    this.presentChecks = presentChecks;
  }

  public isPresentAsync(): Promise<boolean> {
    this.checks++;
    return Promise.resolve(this.checks <= this.presentChecks);
  }

  public requireOutlivesAsync(): Promise<void> {
    return Promise.resolve();
  }

  public checkKilledAsync(): Promise<void> {
    return Promise.resolve();
  }
}
