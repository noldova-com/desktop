/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import vm from "node:vm";

export class WorkflowConditionFixture {
  private static readonly CONDITION: RegExp = /\n {4}if: \$\{\{ (.+) \}\}\n/;
  private static readonly MEMBER: RegExp = /\b(needs|inputs)\.([a-z-]+)/g;
  private readonly expression: string;

  public constructor(job: string) {
    const condition = WorkflowConditionFixture.CONDITION.exec(job)?.[1];
    if (condition === undefined)
      throw new Error(`The job has no condition: ${job}`);
    this.expression = condition.replaceAll(WorkflowConditionFixture.MEMBER, "$1[\"$2\"]");
  }

  public isMet(results: Readonly<Record<string, string>>, inputs: Readonly<Record<string, string>>, isCancelled: boolean = false): boolean {
    const needs = Object.fromEntries(Object.entries(results).map(([job, result]) => [job, { result }]));
    return vm.runInNewContext(`Boolean(${this.expression})`, { needs, inputs, cancelled: () => isCancelled }) === true;
  }
}
