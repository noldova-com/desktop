/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import { Resources } from "../../resources.js";

export class StartupTimeline {
  private readonly now: () => number;
  private readonly kept: string[] = [];
  private write: ((text: string) => void) | null = null;
  private previous: string | null = null;
  private previousAt: number = 0;

  public readonly isOn: boolean;

  public constructor(isOn: boolean, now: () => number = () => performance.now()) {
    this.isOn = isOn;
    this.now = now;
  }

  public static get off(): StartupTimeline {
    return new StartupTimeline(false);
  }

  public static take(environment: NodeJS.ProcessEnv, now?: () => number): StartupTimeline {
    const level = environment[Resources.logLevelVariable];
    delete environment[Resources.logLevelVariable];
    return new StartupTimeline(level?.trim().toLowerCase() === Resources.debugLogLevel, now);
  }

  public pass(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv {
    return this.isOn ? { ...environment, [Resources.logLevelVariable]: Resources.debugLogLevel } : environment;
  }

  public mark(phase: string): void {
    if (!this.isOn)
      return;
    const at = this.now();
    this.add(Resources.formatStartupPhase(phase, at, this.previous, at - this.previousAt));
    this.previous = phase;
    this.previousAt = at;
  }

  public report(source: string, phase: string, at: number): void {
    if (this.isOn)
      this.add(Resources.formatReportedStartupPhase(source, phase, at));
  }

  public attach(write: (text: string) => void): void {
    this.write = write;
    for (const line of this.kept.splice(0))
      write(line);
  }

  private add(line: string): void {
    if (Object.isNull(this.write))
      this.kept.push(line);
    else
      this.write(line);
  }
}
