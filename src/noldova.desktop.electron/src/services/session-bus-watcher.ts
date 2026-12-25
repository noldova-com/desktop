/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IProgramHost } from "../interfaces/i-program-host.js";
import type { StartedProgram } from "../models/started-program.js";
import { Resources } from "../resources.js";

export class SessionBusWatcher {
  private readonly programs: IProgramHost;
  private readonly environment: NodeJS.ProcessEnv;
  private readonly delayAsync: (milliseconds: number) => Promise<void>;
  private readonly monitorArguments: readonly string[];
  private readonly queryArguments: readonly string[];
  private readonly onAnswer: (answer: string | null) => void;
  private monitor: StartedProgram | undefined;
  private turn: number = 0;
  private isWatching: boolean = false;
  private isQuerying: boolean = false;
  private isStale: boolean = false;
  private retryDelay: number = Resources.busMonitorFirstDelay;

  public constructor(programs: IProgramHost, environment: NodeJS.ProcessEnv, delayAsync: (milliseconds: number) => Promise<void>, monitorArguments: readonly string[],
    queryArguments: readonly string[], onAnswer: (answer: string | null) => void) {
    this.programs = programs;
    this.environment = environment;
    this.delayAsync = delayAsync;
    this.monitorArguments = monitorArguments;
    this.queryArguments = queryArguments;
    this.onAnswer = onAnswer;
    this.monitor = undefined;
  }

  public start(): void {
    if (this.isWatching)
      return;
    this.isWatching = true;
    this.watch();
  }

  public stop(): void {
    this.isWatching = false;
    this.turn++;
    this.monitor?.stop();
    this.monitor = undefined;
  }

  private watch(): void {
    const turn = this.turn;
    this.monitor = this.programs.start(Resources.gdbusPath, this.monitorArguments, this.environment, () => this.hear(), () => void this.restartAsync(turn));
    void this.queryAsync();
  }

  private hear(): void {
    this.retryDelay = Resources.busMonitorFirstDelay;
    void this.queryAsync();
  }

  private async restartAsync(turn: number): Promise<void> {
    if (turn !== this.turn)
      return;
    this.monitor = undefined;
    void this.queryAsync();
    const wait = this.retryDelay;
    this.retryDelay = Math.min(wait * Resources.busMonitorDelayGrowth, Resources.busMonitorLongestDelay);
    await this.delayAsync(wait);
    if (this.isWatching && Object.isUndefined(this.monitor))
      this.watch();
  }

  private async queryAsync(): Promise<void> {
    if (this.isQuerying) {
      this.isStale = true;
      return;
    }
    this.isQuerying = true;
    do {
      this.isStale = false;
      const answer = await this.programs.runAsync(Resources.gdbusPath, this.queryArguments, this.environment).then(t => t.trim(), () => null);
      if (this.isWatching)
        this.onAnswer(answer);
    } while (this.isStale && this.isWatching);
    this.isQuerying = false;
  }
}
