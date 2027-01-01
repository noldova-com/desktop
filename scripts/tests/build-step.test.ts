/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { channel } from "node:diagnostics_channel";
import { once } from "node:events";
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

const FORWARDED: readonly NodeJS.Signals[] = ["SIGTERM", "SIGINT"];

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

class SignalledBuild {
  public readonly code: number | null;
  public readonly status: string;
  public readonly report: string;
  public readonly pids: readonly number[];
  public readonly left: readonly number[];
  public readonly next: boolean;

  public constructor(code: number | null, status: string, report: string, pids: readonly number[], left: readonly number[], next: boolean) {
    this.code = code;
    this.status = status;
    this.report = report;
    this.pids = pids;
    this.left = left;
    this.next = next;
  }

  public static async runAsync(signal: NodeJS.Signals): Promise<SignalledBuild> {
    const folder = await mkdtemp(path.join(tmpdir(), "build-step-signal-"));
    let left: readonly number[] = [];
    try {
      const child = path.join(folder, "child.cjs");
      const pids = path.join(folder, "pids.txt");
      await writeFile(child, HUNG_TREE);
      const build = spawn(process.execPath, [path.join(import.meta.dirname, "fixtures", "build-step-run.ts"), child, pids, folder], { stdio: "ignore" });
      const exited = once(build, "exit");
      while (StepOutcome.pidsOf(pids).length < 2)
        await delay(20);
      build.kill(signal);
      const [code] = await exited;
      left = await StepOutcome.leftAsync(StepOutcome.pidsOf(pids));
      return new SignalledBuild(Number.isInteger(code) ? Number(code) : null, SignalledBuild.read(path.join(folder, "status.txt")),
        SignalledBuild.read(path.join(folder, "report.txt")), StepOutcome.pidsOf(pids), left, existsSync(path.join(folder, "next.txt")));
    }
    finally {
      SignalledBuild.stop(left);
      await rm(folder, { recursive: true, force: true, maxRetries: Resources.serialTestRemovalRetries });
    }
  }

  private static read(file: string): string {
    return existsSync(file) ? readFileSync(file, "utf8") : "";
  }

  private static stop(pids: readonly number[]): void {
    for (const pid of pids)
      try {
        process.kill(pid, "SIGKILL");
      }
      catch {
        continue;
      }
  }
}

class StepOutcome {
  public readonly status: number;
  public readonly reports: readonly string[];
  public readonly pids: readonly number[];
  public readonly limits: readonly (number | undefined)[];

  public constructor(status: number, reports: readonly string[], pids: readonly number[], limits: readonly (number | undefined)[]) {
    this.status = status;
    this.reports = reports;
    this.pids = pids;
    this.limits = limits;
  }

  public static async runAsync(script: string, minutes: number | null, stopsOnceStarted: boolean = false): Promise<StepOutcome> {
    const folder = await mkdtemp(path.join(tmpdir(), "build-step-"));
    try {
      const child = path.join(folder, "child.cjs");
      const pids = path.join(folder, "pids.txt");
      await writeFile(child, script);
      const reports: string[] = [];
      const timer = new ManualTimer();
      const deadline = new BuildDeadline(minutes);
      const step = stopsOnceStarted ? new BuildStep(deadline, t => reports.push(t), (stop, limit) => timer.start(stop, limit))
        : new BuildStep(deadline, t => reports.push(t));
      const running = step.runAsync([child, pids], folder);
      if (stopsOnceStarted) {
        while (StepOutcome.pidsOf(pids).length < 2)
          await delay(20);
        for (const stop of timer.stops)
          stop();
      }
      const status = await running;
      return new StepOutcome(status, reports, StepOutcome.pidsOf(pids), timer.limits);
    }
    finally {
      await rm(folder, { recursive: true, force: true, maxRetries: Resources.serialTestRemovalRetries });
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

  public static pidsOf(file: string): readonly number[] {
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

  it("watches both signals before creating a grouped child and releases them even when spawn throws",
    { skip: process.platform === Resources.windowsPlatform ? "only macOS and Linux use a separate process group" : false }, async () => {
      const before = FORWARDED.map(t => process.listenerCount(t));
      const observed: number[][] = [];
      const children = channel("child_process");
      const record = (): void => {
        observed.push(FORWARDED.map(t => process.listenerCount(t)));
      };
      children.subscribe(record);
      try {
        const step = new BuildStep(new BuildDeadline(1), () => undefined);
        assert.equal(await step.runAsync(["-e", "process.exitCode = 0"], tmpdir()), 0);
        assert.deepEqual(observed, [before.map(t => t + 1)]);
        assert.deepEqual(FORWARDED.map(t => process.listenerCount(t)), before);
        await assert.rejects(step.runAsync(["\0"], tmpdir()), { code: "ERR_INVALID_ARG_VALUE" });
        assert.deepEqual(FORWARDED.map(t => process.listenerCount(t)), before);
      }
      finally {
        children.unsubscribe(record);
      }
    });

  for (const signal of FORWARDED)
    it(`passes ${signal} on to a step running in its own group, fails, starts no further step and leaves no process behind`,
      { skip: process.platform === Resources.windowsPlatform ? "a step runs in a group of its own only on macOS and Linux" : false }, async () => {
        const result = await SignalledBuild.runAsync(signal);

        assert.deepEqual([result.code, result.status, result.report, result.pids.length, result.left, result.next],
          [Resources.failedExitCode, `${Resources.failedExitCode} ${Resources.failedExitCode}`, Resources.formatBuildSignalled(signal), 2, [], false]);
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
