/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { describe, it } from "node:test";

import { BuildDeadline } from "../build-deadline.ts";
import { BuildStep } from "../build-step.ts";
import { Resources } from "../resources.ts";

const HUNG_TREE = [
  "const { spawn } = require(\"node:child_process\");",
  "const { writeFileSync } = require(\"node:fs\");",
  "const grandchild = spawn(process.execPath, [\"-e\", \"setInterval(() => {}, 1 << 30)\"], { stdio: \"ignore\" });",
  "writeFileSync(process.argv[2], process.pid + \" \" + grandchild.pid);",
  "setInterval(() => {}, 1 << 30);"
].join("\n");

class ManualTimer {
  public readonly stops: (() => void)[] = [];
  public readonly limits: (number | undefined)[] = [];

  public start(stop: () => void, milliseconds: number | undefined): () => void {
    this.stops.push(stop);
    this.limits.push(milliseconds);
    return ManualTimer.cancel;
  }

  private static cancel(): void {
    return;
  }
}

class ManualSignals {
  public readonly forwards: ((signal: NodeJS.Signals) => void)[] = [];
  public unwatched: number = 0;

  public watch(forward: (signal: NodeJS.Signals) => void): () => void {
    this.forwards.push(forward);
    return () => this.unwatched++;
  }
}

class StepOutcome {
  public readonly status: number;
  public readonly reports: readonly string[];
  public readonly pids: readonly number[];
  public readonly limits: readonly (number | undefined)[];
  public readonly signals: ManualSignals;
  public readonly next: number | null;

  public constructor(status: number, reports: readonly string[], pids: readonly number[], limits: readonly (number | undefined)[],
    signals: ManualSignals, next: number | null) {
    this.status = status;
    this.reports = reports;
    this.pids = pids;
    this.limits = limits;
    this.signals = signals;
    this.next = next;
  }

  public static async runAsync(script: string, minutes: number | null, stopsOnceStarted: boolean = false,
    signal: NodeJS.Signals | null = null): Promise<StepOutcome> {
    const folder = await mkdtemp(path.join(tmpdir(), "build-step-"));
    try {
      const child = path.join(folder, "child.cjs");
      const pids = path.join(folder, "pids.txt");
      await writeFile(child, script);
      const reports: string[] = [];
      const timer = new ManualTimer();
      const signals = new ManualSignals();
      const deadline = new BuildDeadline(minutes);
      const step = new BuildStep(deadline, t => reports.push(t), process.platform, (stop, limit) => timer.start(stop, limit),
        forward => signals.watch(forward));
      const running = step.runAsync([child, pids], folder);
      if (stopsOnceStarted || signal !== null) {
        while (StepOutcome.pidsOf(pids).length < 2)
          await delay(20);
        for (const stop of stopsOnceStarted ? timer.stops : [])
          stop();
        if (signal !== null)
          signals.forwards.forEach(t => t(signal));
      }
      const status = await running;
      const next = signal === null ? null : await step.runAsync([child, path.join(folder, "next.txt")], folder);
      if (existsSync(path.join(folder, "next.txt")))
        reports.push("next step started");
      return new StepOutcome(status, reports, StepOutcome.pidsOf(pids), timer.limits, signals, next);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  }

  public static async leftAsync(pids: readonly number[]): Promise<readonly number[]> {
    let left = pids.filter(t => StepOutcome.isRunning(t));
    for (let tries = 0; tries < 50 && left.length > 0; tries++) {
      await delay(100);
      left = left.filter(t => StepOutcome.isRunning(t));
    }
    return left;
  }

  private static pidsOf(file: string): readonly number[] {
    const text = existsSync(file) ? readFileSync(file, "utf8") : "";
    return /^\d+ \d+$/u.test(text) ? text.split(" ").map(t => Number(t)) : [];
  }

  private static isRunning(pid: number): boolean {
    try {
      process.kill(pid, 0);
      return true;
    }
    catch {
      return false;
    }
  }
}

describe("BuildStep", () => {
  it("stops a step that never ends at the deadline, with its own child, says the build ran out of time, and leaves no process behind", async () => {
    const result = await StepOutcome.runAsync(HUNG_TREE, 1, true);

    assert.equal(result.status, Resources.failedExitCode);
    assert.deepEqual(result.reports, [Resources.formatBuildOutOfTime(1)]);
    assert.equal(result.pids.length, 2);
    assert.equal(result.limits.length, 1);
    assert.ok(Number(result.limits[0]) > 0 && Number(result.limits[0]) <= Resources.millisecondsPerMinute, String(result.limits[0]));
    assert.deepEqual(await StepOutcome.leftAsync(result.pids), []);
  });

  it("passes SIGTERM and SIGINT to a step in its own group, leaves no process behind, and starts no further step",
    { skip: process.platform === Resources.windowsPlatform ? "a step runs in a group of its own only on macOS and Linux" : false }, async () => {
      const terminated = await StepOutcome.runAsync(HUNG_TREE, 1, false, "SIGTERM");
      const interrupted = await StepOutcome.runAsync(HUNG_TREE, 1, false, "SIGINT");

      assert.deepEqual([terminated.status, terminated.reports, terminated.pids.length, terminated.signals.forwards.length, terminated.signals.unwatched,
        terminated.next], [Resources.failedExitCode, [Resources.formatBuildSignalled("SIGTERM")], 2, 1, 1, Resources.failedExitCode]);
      assert.deepEqual([interrupted.status, interrupted.reports, interrupted.pids.length, interrupted.next],
        [Resources.failedExitCode, [Resources.formatBuildSignalled("SIGINT")], 2, Resources.failedExitCode]);
      assert.deepEqual(await StepOutcome.leftAsync([...terminated.pids, ...interrupted.pids]), []);
    });

  it("watches for no signal when the step runs without a group of its own: with no deadline, or on Windows", async () => {
    const unlimited = await StepOutcome.runAsync("process.exitCode = 0;", null);
    const limited = await StepOutcome.runAsync("process.exitCode = 0;", 1);

    assert.deepEqual([unlimited.status, unlimited.signals.forwards.length, limited.status, limited.signals.forwards.length],
      [0, 0, 0, process.platform === Resources.windowsPlatform ? 0 : 1]);
  });

  it("gives a step's own exit code when it ends before the deadline, or with no deadline at all", async () => {
    const limited = await StepOutcome.runAsync("process.exitCode = 3;", 1);
    const unlimited = await StepOutcome.runAsync("process.exitCode = 0;", null);

    assert.deepEqual([limited.status, limited.reports, unlimited.status, unlimited.reports], [3, [], 0, []]);
  });

  it("starts no step once the deadline has passed", async () => {
    const result = await StepOutcome.runAsync("require(\"node:fs\").writeFileSync(process.argv[2], \"1\");", 0);

    assert.deepEqual([result.status, result.reports, result.pids], [Resources.failedExitCode, [Resources.formatBuildOutOfTime(0)], []]);
  });
});
