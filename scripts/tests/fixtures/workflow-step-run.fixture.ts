/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

export class WorkflowStepRun {
  public readonly status: number | null;
  public readonly output: string;
  public readonly errors: string;
  public readonly trace: string;
  public readonly milliseconds: number;

  public constructor(status: number | null, output: string, errors: string, trace: string, milliseconds: number) {
    this.status = status;
    this.output = output;
    this.errors = errors;
    this.trace = trace;
    this.milliseconds = milliseconds;
  }

  public describe(step: string): string {
    return [`The workflow step ${step} took ${Math.round(this.milliseconds)} ms and ended with status ${this.status}.`, "Its output:", this.output,
      "Its errors:", this.errors, "Its trace, each command after the time it started:", this.trace, String()].join("\n");
  }
}
