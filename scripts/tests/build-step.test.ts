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

class StepOutcome {
  public readonly status: number;
  public readonly reports: readonly string[];
  public readonly pids: readonly number[];
  public readonly seconds: number;

  public constructor(status: number, reports: readonly string[], pids: readonly number[], seconds: number) {
    this.status = status;
    this.reports = reports;
    this.pids = pids;
    this.seconds = seconds;
  }

  public static async runAsync(script: string, minutes: number | null): Promise<StepOutcome> {
    const folder = await mkdtemp(path.join(tmpdir(), "build-step-"));
    try {
      const child = path.join(folder, "child.cjs");
      const pids = path.join(folder, "pids.txt");
      await writeFile(child, script);
      const reports: string[] = [];
      const started = Date.now();
      const status = await new BuildStep(new BuildDeadline(minutes), t => reports.push(t)).runAsync([child, pids], folder);
      const seconds = (Date.now() - started) / 1000;
      const listed = existsSync(pids) ? readFileSync(pids, "utf8").split(" ").map(t => Number(t)) : [];
      return new StepOutcome(status, reports, listed, seconds);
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
    const result = await StepOutcome.runAsync(HUNG_TREE, 0.05);

    assert.equal(result.status, Resources.failedExitCode);
    assert.deepEqual(result.reports, [Resources.formatBuildOutOfTime(0.05)]);
    assert.equal(result.pids.length, 2);
    assert.ok(result.seconds >= 2.9 && result.seconds < 30, String(result.seconds));
    assert.deepEqual(await StepOutcome.leftAsync(result.pids), []);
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
