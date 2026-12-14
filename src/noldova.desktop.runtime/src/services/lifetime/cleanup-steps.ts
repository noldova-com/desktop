/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../../resources.js";

export class CleanupSteps {
  private readonly report: (failure: unknown) => void;
  private readonly failures: unknown[] = [];

  public constructor(report: (failure: unknown) => void) {
    this.report = report;
  }

  public async runAsync(step: () => unknown): Promise<void> {
    try {
      await step();
    }
    catch (error) {
      this.failures.push(error);
      this.report(error);
    }
  }

  public complete(): void {
    if (this.failures.length > 1)
      throw new AggregateError(this.failures, Resources.formatStopStepsFailed(this.failures.length));
    if (this.failures.length > 0)
      throw this.failures[0];
  }
}
