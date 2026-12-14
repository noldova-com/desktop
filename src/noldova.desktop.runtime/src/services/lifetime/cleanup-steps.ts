/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { inspect } from "node:util";

import { Resources } from "../../resources.js";
import type { RuntimeLog } from "./runtime-log.js";

export class CleanupSteps {
  private readonly log: RuntimeLog | null;
  private readonly failures: unknown[] = [];

  public constructor(log: RuntimeLog | null) {
    this.log = log;
  }

  public async runAsync(step: () => unknown): Promise<void> {
    try {
      await step();
    }
    catch (error) {
      this.failures.push(error);
      this.log?.writeLine(inspect(error));
    }
  }

  public complete(): void {
    if (this.failures.length > 1)
      throw new AggregateError(this.failures, Resources.formatStopStepsFailed(this.failures.length));
    if (this.failures.length > 0)
      throw this.failures[0];
  }
}
