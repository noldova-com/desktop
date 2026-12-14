/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { Resources } from "../resources.ts";
import { NpmFakeRun } from "./fixtures/npm-fake-run.fixture.ts";
import { NpmFakeFixture } from "./fixtures/npm-fake.fixture.ts";
import { NpmLogsFixture } from "./fixtures/npm-logs.fixture.ts";
import { WorkflowStepFixture } from "./fixtures/workflow-step.fixture.ts";

const ARGUMENTS = ["ci", "--no-audit", "--no-fund"];
const HEADER = Resources.npmCiDropped([], 5000).trimEnd();

class InstallOutcome {
  public readonly status: number | null;
  public readonly calls: readonly string[];
  public readonly output: string;
  public readonly sleeps: readonly string[];
  public readonly starts: readonly string[];

  public constructor(status: number | null, calls: readonly string[], output: string, sleeps: readonly string[], starts: readonly string[]) {
    this.status = status;
    this.calls = calls;
    this.output = output;
    this.sleeps = sleeps;
    this.starts = starts;
  }

  public static async runAsync(plan: readonly NpmFakeRun[], ending: string = "\n", stallSeconds: number = 0): Promise<InstallOutcome> {
    await using npm = await NpmFakeFixture.createAsync(plan, ending, stallSeconds);
    const result = await WorkflowStepFixture.runAsync(WorkflowStepFixture.readRun("package-app.yml", "Install the dependencies"), npm.folder, npm.bin, { BASH_ENV: npm.functions });
    return new InstallOutcome(result.status, await npm.readCallsAsync(), result.output, await npm.readSleepsAsync(), await npm.readStartsAsync());
  }
}

describe("package-app.yml's install step", () => {
  it("runs npm ci again 5 seconds after a read that timed out and prints the last requests before it", async () => {
    const result = await InstallOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.STALLED), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 0);
    assert.deepEqual(result.calls, [JSON.stringify(ARGUMENTS), JSON.stringify(ARGUMENTS)]);
    assert.equal(result.output, Resources.npmCiDropped(NpmLogsFixture.REQUESTS.slice(-5), 5000));
    assert.deepEqual(result.sleeps, ["5"]);
  });

  it("runs npm ci again after a read the connection reset", async () => {
    const result = await InstallOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.RESET), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 0);
    assert.equal(result.calls.length, 2);
  });

  it("runs npm ci again after a download the connection reset, which npm logs as aborted with no syscall", async () => {
    const result = await InstallOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.ABORTED), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 0);
    assert.equal(result.calls.length, 2);
  });

  it("runs npm ci again after a registry name it couldn't look up, which npm logs as ENOTFOUND on getaddrinfo", async () => {
    const result = await InstallOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.NOT_FOUND), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 0);
    assert.equal(result.calls.length, 2);
  });

  it("fails at once on ENOTFOUND from any other call than a lookup", async () => {
    const result = await InstallOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.NOT_FOUND_ELSEWHERE), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 196);
    assert.equal(result.calls.length, 1);
  });

  it("runs npm ci again after a registry connection that went idle, which npm logs as EIDLETIMEOUT with no syscall", async () => {
    const result = await InstallOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.IDLE), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 0);
    assert.equal(result.calls.length, 2);
  });

  it("recognizes the stalled read in a log whose lines end in CRLF", async () => {
    const result = await InstallOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.STALLED), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)], "\r\n");

    assert.equal(result.status, 0);
    assert.equal(result.calls.length, 2);
  });

  it("runs npm ci up to three more times, 5, 30 and 60 seconds after each stall, and fails with the last run's status", async () => {
    const result = await InstallOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.STALLED), new NpmFakeRun(196, NpmLogsFixture.RESET),
      new NpmFakeRun(196, NpmLogsFixture.ABORTED), new NpmFakeRun(197, NpmLogsFixture.STALLED), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 197);
    assert.equal(result.calls.length, 4);
    assert.deepEqual(result.sleeps, ["5", "30", "60"]);
    assert.equal(result.output, [5000, 30000, 60000].map(t => Resources.npmCiDropped(NpmLogsFixture.REQUESTS.slice(-5), t)).join(""));
  });

  it("runs no more once the next run would start more than 10 minutes after the first, and says so", async () => {
    const result = await InstallOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.STALLED), new NpmFakeRun(196, NpmLogsFixture.STALLED),
      new NpmFakeRun(197, NpmLogsFixture.STALLED), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)], "\n", 300);

    assert.equal(result.status, 197);
    assert.equal(result.calls.length, 3);
    assert.deepEqual(result.sleeps, ["5", "30"]);
    assert.ok(result.output.endsWith(Resources.npmCiOutOfTime()));
  });

  it("fails at once on a timeout while connecting, as npm already retries those", async () => {
    const result = await InstallOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.CONNECTING), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 196);
    assert.equal(result.calls.length, 1);
    assert.ok(!result.output.includes(HEADER));
  });

  it("fails at once on any other error", async () => {
    const result = await InstallOutcome.runAsync([new NpmFakeRun(1, NpmLogsFixture.OTHER), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 1);
    assert.equal(result.calls.length, 1);
    assert.ok(!result.output.includes(HEADER));
  });

  it("runs npm ci once when it succeeds", async () => {
    const result = await InstallOutcome.runAsync([new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 0);
    assert.equal(result.calls.length, 1);
    assert.equal(result.output, "");
    assert.deepEqual(result.sleeps, []);
  });

  it("starts one program for the logs' folder, then one for each npm ci and one to read a failed one's log, since each start is slow on Windows", async () => {
    const result = await InstallOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.STALLED), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 0);
    assert.deepEqual(result.starts, ["mktemp", "ci", "grep", "ci"]);
  });
});
