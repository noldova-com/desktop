/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { Resources } from "./resources.ts";

export class BuildDeadline {
  public readonly minutes: number | null;
  private readonly end: number;
  private readonly now: () => number;

  public constructor(minutes: number | null, now: () => number = Date.now) {
    this.minutes = minutes;
    this.now = now;
    this.end = minutes === null ? Number.POSITIVE_INFINITY : now() + minutes * Resources.millisecondsPerMinute;
  }

  public static fromEnvironment(environment: NodeJS.ProcessEnv, now: () => number = Date.now): BuildDeadline {
    return new BuildDeadline(environment[Resources.ciVariable] === Resources.ciVariableSet ? Resources.buildTimeLimitMinutes : null, now);
  }

  public remaining(): number | undefined {
    return this.minutes === null ? undefined : Math.max(Resources.buildLeastTimeout, this.end - this.now());
  }

  public isPast(): boolean {
    return this.now() >= this.end;
  }
}
