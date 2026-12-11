/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { mkdirSync, statSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { FolderCreation } from "../../src/noldova.desktop.build/src/services/files/folder-creation.ts";
import { BuildDeadline } from "../build-deadline.ts";
import { NpmCi } from "../npm-ci.ts";
import { Resources } from "../resources.ts";
import { NpmFakeRun } from "./fixtures/npm-fake-run.fixture.ts";
import { NpmFakeFixture } from "./fixtures/npm-fake.fixture.ts";
import { NpmLogsFixture } from "./fixtures/npm-logs.fixture.ts";

const ARGUMENTS = ["ci", "--ignore-scripts"];

class NpmCiOutcome {
  public readonly status: number;
  public readonly calls: readonly string[];
  public readonly reports: readonly string[];
  public readonly waits: readonly number[];

  public constructor(status: number, calls: readonly string[], reports: readonly string[], waits: readonly number[]) {
    this.status = status;
    this.calls = calls;
    this.reports = reports;
    this.waits = waits;
  }

  public static async runAsync(plan: readonly NpmFakeRun[], ending: string = "\n", stall: number = 0, minutes: number | null = null): Promise<NpmCiOutcome> {
    await using npm = await NpmFakeFixture.createAsync(plan, ending);
    const clock = new FakeClock(stall);
    const reports: string[] = [];
    const deadline = new BuildDeadline(minutes, () => clock.now());
    const status = NpmCi.run(npm.script, ARGUMENTS, npm.folder, t => reports.push(t), t => clock.wait(t), () => clock.now(), deadline);
    return new NpmCiOutcome(status, await npm.readCallsAsync(), reports, clock.waits);
  }
}

class FakeClock {
  public readonly waits: number[] = [];
  private readonly stall: number;
  private time: number = 0;

  public constructor(stall: number) {
    this.stall = stall;
  }

  public now(): number {
    return this.time;
  }

  public wait(milliseconds: number): void {
    this.waits.push(milliseconds);
    this.time += milliseconds + this.stall;
  }
}

class RefusalCase {
  public readonly code: string;
  public readonly isMade: boolean;

  public constructor(code: string, isMade: boolean) {
    this.code = code;
    this.isMade = isMade;
  }
}

describe("NpmCi", () => {
  it("runs npm ci again 5 seconds after a read that timed out and reports the last requests before it", async () => {
    const result = await NpmCiOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.STALLED), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 0);
    assert.deepEqual(result.calls, [JSON.stringify(ARGUMENTS), JSON.stringify(ARGUMENTS)]);
    assert.deepEqual(result.reports, [Resources.npmCiDropped(NpmLogsFixture.REQUESTS.slice(-5), 5000)]);
    assert.deepEqual(result.waits, [5000]);
  });

  it("runs npm ci again after a read the connection reset", async () => {
    const result = await NpmCiOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.RESET), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 0);
    assert.equal(result.calls.length, 2);
  });

  it("runs npm ci again after a download the connection reset, which npm logs as aborted with no syscall", async () => {
    const result = await NpmCiOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.ABORTED), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 0);
    assert.equal(result.calls.length, 2);
  });

  it("runs npm ci again after a registry name it couldn't look up, which npm logs as ENOTFOUND on getaddrinfo", async () => {
    const result = await NpmCiOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.NOT_FOUND), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 0);
    assert.equal(result.calls.length, 2);
  });

  it("fails at once on ENOTFOUND from any other call than a lookup", async () => {
    const result = await NpmCiOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.NOT_FOUND_ELSEWHERE), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 196);
    assert.equal(result.calls.length, 1);
  });

  it("runs npm ci again after a registry connection that went idle, which npm logs as EIDLETIMEOUT with no syscall", async () => {
    const result = await NpmCiOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.IDLE), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 0);
    assert.equal(result.calls.length, 2);
  });

  it("recognizes the stalled read in a log whose lines end in CRLF", async () => {
    const result = await NpmCiOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.STALLED), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)], "\r\n");

    assert.equal(result.status, 0);
    assert.equal(result.calls.length, 2);
  });

  it("runs npm ci up to three more times, 5, 30 and 60 seconds after each stall, and fails with the last run's status", async () => {
    const result = await NpmCiOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.STALLED), new NpmFakeRun(196, NpmLogsFixture.RESET),
      new NpmFakeRun(196, NpmLogsFixture.ABORTED), new NpmFakeRun(197, NpmLogsFixture.STALLED), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 197);
    assert.equal(result.calls.length, 4);
    assert.deepEqual(result.waits, [5000, 30000, 60000]);
    assert.deepEqual(result.reports, [5000, 30000, 60000].map(t => Resources.npmCiDropped(NpmLogsFixture.REQUESTS.slice(-5), t)));
  });

  it("succeeds on the third run after two stalls", async () => {
    const result = await NpmCiOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.STALLED), new NpmFakeRun(196, NpmLogsFixture.STALLED),
      new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 0);
    assert.deepEqual(result.waits, [5000, 30000]);
  });

  it("runs no more once the next run would start more than 10 minutes after the first, and says so", async () => {
    const result = await NpmCiOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.STALLED), new NpmFakeRun(196, NpmLogsFixture.STALLED),
      new NpmFakeRun(197, NpmLogsFixture.STALLED), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)], "\n", 300000);

    assert.equal(result.status, 197);
    assert.equal(result.calls.length, 3);
    assert.deepEqual(result.waits, [5000, 30000]);
    assert.equal(result.reports.at(-1), Resources.npmCiOutOfTime());
  });

  it("starts no more runs once the build's own time limit has passed while it waited", async () => {
    const result = await NpmCiOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.STALLED), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)], "\n", 60000, 1);

    assert.equal(result.status, 196);
    assert.equal(result.calls.length, 1);
    assert.deepEqual(result.waits, [5000]);
  });

  it("neither reports nor waits for another run when the build's limit passed during a run whose log looks retriable", async () => {
    await using npm = await NpmFakeFixture.createAsync([new NpmFakeRun(196, NpmLogsFixture.STALLED), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)], "\n");
    const times = [0, 0];
    const deadline = new BuildDeadline(1, () => times.shift() ?? Resources.millisecondsPerMinute);
    const reports: string[] = [];
    const waits: number[] = [];

    const status = NpmCi.run(npm.script, ARGUMENTS, npm.folder, t => reports.push(t), t => waits.push(t), () => 0, deadline);

    assert.deepEqual([status, (await npm.readCallsAsync()).length, reports, waits], [196, 1, [], []]);
  });

  it("stops an npm ci run still going at the build's limit and fails the install", async () => {
    const folder = await mkdtemp(path.join(tmpdir(), "npm-ci-hung-"));
    try {
      const hung = path.join(folder, "hung.cjs");
      await writeFile(hung, "setInterval(() => {}, 1 << 30);");
      const reports: string[] = [];

      const status = NpmCi.run(hung, ARGUMENTS, folder, t => reports.push(t), () => undefined, Date.now, new BuildDeadline(1 / 60));

      assert.deepEqual([status, reports], [Resources.failedExitCode, []]);
    }
    finally {
      await rm(folder, { recursive: true, force: true });
    }
  });

  it("fails at once on a timeout while connecting, as npm already retries those", async () => {
    const result = await NpmCiOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.CONNECTING), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 196);
    assert.equal(result.calls.length, 1);
    assert.deepEqual(result.reports, []);
  });

  it("fails at once on any other error, also after a stall", async () => {
    const other = await NpmCiOutcome.runAsync([new NpmFakeRun(1, NpmLogsFixture.OTHER), new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);
    const afterStall = await NpmCiOutcome.runAsync([new NpmFakeRun(196, NpmLogsFixture.STALLED), new NpmFakeRun(1, NpmLogsFixture.OTHER),
      new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.deepEqual([other.status, other.calls.length, other.reports, other.waits], [1, 1, [], []]);
    assert.deepEqual([afterStall.status, afterStall.calls.length, afterStall.waits], [1, 2, [5000]]);
  });

  it("runs npm ci once when it succeeds", async () => {
    const result = await NpmCiOutcome.runAsync([new NpmFakeRun(0, NpmLogsFixture.REQUESTS)]);

    assert.equal(result.status, 0);
    assert.equal(result.calls.length, 1);
    assert.deepEqual(result.reports, []);
  });

  it("makes its log folder in the parent for its owner only, named by its prefix and six letters and digits", async () => {
    await withParentAsync(parent => {
      const asked: string[] = [];

      const folder = NpmCi.createLogsFolder(parent, (target, options) => {
        asked.push(`${String(target)} ${JSON.stringify(options)}`);
        mkdirSync(target, options);
        return undefined;
      });

      assert.deepEqual(asked, [`${folder} {"mode":448}`]);
      assert.equal(path.dirname(folder), parent);
      assert.match(path.basename(folder), /^npm-ci-logs-[A-Za-z0-9]{6}$/);
      assert.ok(statSync(folder).isDirectory());
      if (process.platform !== "win32")
        assert.equal((statSync(folder).mode & 0o777).toString(8), "700");
    });
  });

  it("keeps the log folder it made when Windows still answers EPERM", async () => {
    await withParentAsync(parent => {
      let made = "";

      const folder = NpmCi.createLogsFolder(parent, target => {
        made = String(target);
        mkdirSync(made);
        throw fail("EPERM", made);
      });

      assert.equal(folder, made);
      assert.ok(statSync(folder).isDirectory());
    });
  });

  for (const refusal of [new RefusalCase("EPERM", false), new RefusalCase("EACCES", true)])
    it(`passes on ${refusal.code} ${refusal.isMade ? "even for a folder that is there" : "when no folder is there"}`, async () => {
      await withParentAsync(parent => {
        let target = "";

        assert.throws(() => NpmCi.createLogsFolder(parent, folder => {
          target = String(folder);
          if (refusal.isMade)
            mkdirSync(target);
          throw fail(refusal.code, target);
        }), (error: unknown) => error instanceof Error && error.message === `${refusal.code}: operation not permitted, mkdir '${target}'`);
      });
    });
});

function fail(code: string, folder: string): Error {
  return Object.assign(new Error(`${code}: operation not permitted, mkdir '${folder}'`), { code });
}

async function withParentAsync(run: (parent: string) => void): Promise<void> {
  const parent = await FolderCreation.createTemporaryAsync("npm-ci-test-");
  try {
    run(parent);
  }
  finally {
    await rm(parent, { recursive: true, force: true });
  }
}
