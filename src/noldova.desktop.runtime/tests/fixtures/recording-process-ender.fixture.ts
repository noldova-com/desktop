/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import "@noldova/context.core";

import type { IProcessEnder } from "../../src/interfaces/i-process-ender.js";
import { KeptProgram } from "../../src/models/kept-program.js";
import { ProcessEnding } from "../../src/models/process-ending.js";
import type { ProcessRecord } from "../../src/models/process-record.js";
import type { RunningProcess } from "../../src/models/running-process.js";
import { ProcessSignals } from "../../src/services/process/process-signals.js";

export class RecordingProcessEnderFixture implements IProcessEnder {
  private readonly graceMilliseconds: number;
  private readonly released: PromiseWithResolvers<number> = Promise.withResolvers<number>();

  public readonly calls: string[] = [];
  public claimFailure: Error | null = null;
  public exitFailure: Error | null = null;
  public stopFailure: Error | null = null;
  public keepsLeft: boolean = false;
  public releasesOutput: boolean = false;
  public readonly forced: number[] = [];

  public constructor(graceMilliseconds: number = 300) {
    this.graceMilliseconds = graceMilliseconds;
  }

  public release(): void {
    this.released.resolve(0);
  }

  public adopt(processId: number, holdsDescendants: boolean): void {
    this.calls.push(`adopt ${processId} ${holdsDescendants}`);
  }

  public claim(record: ProcessRecord): void {
    this.calls.push(`claim ${record.moduleId} ${record.processId}`);
    if (!Object.isNull(this.claimFailure))
      throw this.claimFailure;
  }

  public findConsoleHost(): null {
    return null;
  }

  public readExitCodeAsync(): Promise<number | undefined> {
    return Promise.resolve(undefined);
  }

  public async stopAsync(running: readonly RunningProcess[], kept: readonly KeptProgram[]): Promise<readonly ProcessEnding[]> {
    this.calls.push(`stop ${running.map(t => `${t.record.processId} ${t.signal}`).join()}|${kept.map(t => t.record.processId).join()}`);
    if (!Object.isNull(this.stopFailure))
      throw this.stopFailure;
    for (const item of running) {
      item.beginEnd();
      if (this.releasesOutput)
        item.releaseOutput();
    }
    const ends = await Promise.all(running.map(t => ProcessSignals.waitForAsync(Promise.race([t.exitTime, this.released.promise]), this.graceMilliseconds)));
    return [
      ...running.map((t, u) => new ProcessEnding(t.record, this.forced, Object.isUndefined(ends[u]) ? [t.record.processId] : [])),
      ...kept.map(t => new ProcessEnding(t.record, this.forced))
    ];
  }

  public endAfterExitAsync(record: ProcessRecord, isClean: boolean): Promise<readonly ProcessEnding[] | KeptProgram> {
    this.calls.push(`exited ${record.processId} ${isClean}`);
    if (!Object.isNull(this.exitFailure))
      return Promise.reject(this.exitFailure);
    return Promise.resolve(this.keepsLeft ? new KeptProgram(record, []) : [new ProcessEnding(record, this.forced)]);
  }

  public followAsync(): Promise<readonly ProcessEnding[]> {
    return Promise.resolve([]);
  }

  public stopKeptAsync(): Promise<readonly ProcessEnding[]> {
    return Promise.resolve([]);
  }

  public releaseKeptAsync(): Promise<readonly ProcessEnding[] | null> {
    return Promise.resolve(null);
  }

  public endLeftoversAsync(): Promise<readonly ProcessEnding[]> {
    return Promise.resolve([]);
  }
}
