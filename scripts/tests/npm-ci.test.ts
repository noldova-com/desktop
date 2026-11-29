/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import assert from "node:assert/strict";
import { mkdirSync, statSync } from "node:fs";
import { rm } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";

import { FolderCreation } from "../../src/noldova.desktop.build/src/services/files/folder-creation.ts";
import { NpmCi } from "../npm-ci.ts";
import { Resources } from "../resources.ts";
import { NpmFakeFixture } from "./fixtures/npm-fake.fixture.ts";
import { NpmLogsFixture } from "./fixtures/npm-logs.fixture.ts";

const ARGUMENTS = ["ci", "--ignore-scripts"];

async function runAsync(plan: readonly (readonly [number, readonly string[]])[], ending: string = "\n")
  : Promise<{ status: number, calls: readonly string[], reports: readonly string[], waits: readonly number[] }> {
  await using npm = await NpmFakeFixture.createAsync(plan, ending);
  const reports: string[] = [];
  const waits: number[] = [];
  const status = NpmCi.run(npm.script, ARGUMENTS, npm.folder, t => reports.push(t), t => waits.push(t));
  return { status, calls: await npm.readCallsAsync(), reports, waits };
}

describe("NpmCi", () => {
  it("runs npm ci once more after a read that timed out and reports the last requests before it", async () => {
    const result = await runAsync([[196, NpmLogsFixture.STALLED], [0, NpmLogsFixture.REQUESTS]]);

    assert.equal(result.status, 0);
    assert.deepEqual(result.calls, [JSON.stringify(ARGUMENTS), JSON.stringify(ARGUMENTS)]);
    assert.deepEqual(result.reports, [Resources.npmCiDropped(NpmLogsFixture.REQUESTS.slice(-5))]);
    assert.deepEqual(result.waits, [Resources.npmCiRetryPause]);
  });

  it("runs npm ci once more after a read the connection reset", async () => {
    const result = await runAsync([[196, NpmLogsFixture.RESET], [0, NpmLogsFixture.REQUESTS]]);

    assert.equal(result.status, 0);
    assert.equal(result.calls.length, 2);
  });

  it("runs npm ci once more after a download the connection reset, which npm logs as aborted with no syscall", async () => {
    const result = await runAsync([[196, NpmLogsFixture.ABORTED], [0, NpmLogsFixture.REQUESTS]]);

    assert.equal(result.status, 0);
    assert.equal(result.calls.length, 2);
  });

  it("recognizes the stalled read in a log whose lines end in CRLF", async () => {
    const result = await runAsync([[196, NpmLogsFixture.STALLED], [0, NpmLogsFixture.REQUESTS]], "\r\n");

    assert.equal(result.status, 0);
    assert.equal(result.calls.length, 2);
  });

  it("fails with the second run's status when the second run stalls too, and runs no third", async () => {
    const result = await runAsync([[196, NpmLogsFixture.STALLED], [196, NpmLogsFixture.STALLED], [0, NpmLogsFixture.REQUESTS]]);

    assert.equal(result.status, 196);
    assert.equal(result.calls.length, 2);
  });

  it("fails at once on a timeout while connecting, as npm already retries those", async () => {
    const result = await runAsync([[196, NpmLogsFixture.CONNECTING], [0, NpmLogsFixture.REQUESTS]]);

    assert.equal(result.status, 196);
    assert.equal(result.calls.length, 1);
    assert.deepEqual(result.reports, []);
  });

  it("fails at once on any other error", async () => {
    const result = await runAsync([[1, NpmLogsFixture.OTHER], [0, NpmLogsFixture.REQUESTS]]);

    assert.equal(result.status, 1);
    assert.equal(result.calls.length, 1);
    assert.deepEqual(result.reports, []);
    assert.deepEqual(result.waits, []);
  });

  it("runs npm ci once when it succeeds", async () => {
    const result = await runAsync([[0, NpmLogsFixture.REQUESTS]]);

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

  for (const [code, isMade] of [["EPERM", false], ["EACCES", true]] as const)
    it(`passes on ${code} ${isMade ? "even for a folder that is there" : "when no folder is there"}`, async () => {
      await withParentAsync(parent => {
        let target = "";

        assert.throws(() => NpmCi.createLogsFolder(parent, folder => {
          target = String(folder);
          if (isMade)
            mkdirSync(target);
          throw fail(code, target);
        }), (error: unknown) => error instanceof Error && error.message === `${code}: operation not permitted, mkdir '${target}'`);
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
