/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "../../resources.js";
import { ErrorText } from "../diagnostics/error-text.js";
import type { RuntimeLog } from "./runtime-log.js";

export class CleanupSteps {
  private readonly log: Pick<RuntimeLog, "writeLine"> | null;
  private readonly failures: unknown[] = [];

  public constructor(log: Pick<RuntimeLog, "writeLine"> | null) {
    this.log = log;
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

  private report(error: unknown): void {
    try {
      this.log?.writeLine(ErrorText.describe(error));
    }
    catch (failure) {
      this.failures.push(failure);
    }
  }
}
