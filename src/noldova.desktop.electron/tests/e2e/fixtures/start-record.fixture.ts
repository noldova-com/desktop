/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ChildProcessByStdio, spawn } from "node:child_process";
import type { Readable } from "node:stream";

import "@noldova/context.core";

import { ErrorCodeFixture } from "./error-code.fixture.ts";

export class StartRecordFixture {
  private static readonly HEADER: string = "each second beside it: local time, processor %, system disk read MB/s, system disk idle %, free memory MB";
  private static readonly COUNTERS: readonly string[] = [
    "\\Processor(_Total)\\% Processor Time",
    "\\LogicalDisk(C:)\\Disk Read Bytes/sec",
    "\\LogicalDisk(C:)\\% Idle Time",
    "\\Memory\\Available MBytes"
  ];
  private static readonly ROW: RegExp = /^"\d\d\/\d\d\/\d{4} (?<time>\d\d:\d\d:\d\d\.\d+)","(?<processor>[^"]*)","(?<read>[^"]*)","(?<idle>[^"]*)","(?<memory>[^"]*)"$/;
  private static readonly STEP: RegExp = /^\S+ Debug: startup reached /;
  private static readonly MEGABYTE: number = 1024 * 1024;
  private readonly meter: ChildProcessByStdio<null, Readable, null>;
  private readonly output: string[] = [];
  private failure: string = "no sample came";

  private constructor(meter: ChildProcessByStdio<null, Readable, null>) {
    this.meter = meter;
    meter.stdout.on("data", (data: Buffer) => this.output.push(data.toString()));
    meter.once("error", (error: Error) => {
      this.failure = ErrorCodeFixture.messageOf(error);
    });
  }

  public static start(): StartRecordFixture {
    return new StartRecordFixture(spawn("typeperf", [...StartRecordFixture.COUNTERS, "-si", "1"], { stdio: ["ignore", "pipe", "ignore"], windowsHide: true }));
  }

  public stop(): void {
    this.meter.kill();
  }

  public describe(log: string, slowStart: RegExp): string {
    return StartRecordFixture.format(log, slowStart, this.output.join(String.empty), this.failure);
  }

  public static format(log: string, slowStart: RegExp, output: string, failure: string): string {
    const rows = output.split(/\r?\n/).flatMap(t => {
      const { time, processor, read, idle, memory } = StartRecordFixture.ROW.exec(t)?.groups ?? {};
      return Object.isUndefined(time) ? [] : [[time, Number(processor).toFixed(0), (Number(read) / StartRecordFixture.MEGABYTE).toFixed(1), Number(idle).toFixed(0), Number(memory).toFixed(0)].join(", ")];
    });
    return [
      "the machine's first start of the app was slow or failed:",
      ...log.split(/\r?\n/).filter(t => StartRecordFixture.STEP.test(t) || slowStart.test(t)),
      StartRecordFixture.HEADER,
      ...rows.length > 0 ? rows : [`not read: ${failure}`]
    ].join("\n");
  }
}
