/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawnSync } from "node:child_process";
import { randomInt } from "node:crypto";
import { mkdirSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { NpmStall } from "../src/noldova.desktop.build/src/models/processes/npm-stall.ts";
import { BuildDeadline } from "./build-deadline.ts";
import { NpmCiAttempt } from "./npm-ci-attempt.ts";
import { Resources } from "./resources.ts";

export class NpmCi {
  public static run(npm: string, commandArguments: readonly string[], root: string, report: (text: string) => void,
    wait: (milliseconds: number) => void = NpmCi.sleep, now: () => number = Date.now, deadline: BuildDeadline = new BuildDeadline(null)): number {
    const start = now();
    let last = NpmCi.attempt(npm, commandArguments, root, deadline);
    for (const pause of Resources.npmCiRetryPauses) {
      if (last.status === Resources.successExitCode || !NpmStall.isRetriable(last.log) || deadline.isPast())
        return last.status;
      if (now() - start + pause > Resources.npmCiRetryLimit) {
        report(Resources.npmCiOutOfTime());
        return last.status;
      }
      report(Resources.npmCiDropped(last.log.split(/\r?\n/).filter(t => Resources.npmCiRequestPattern.test(t)).slice(-Resources.npmCiRequestLines), pause));
      wait(pause);
      if (deadline.isPast())
        return last.status;
      last = NpmCi.attempt(npm, commandArguments, root, deadline);
    }
    return last.status;
  }

  public static createLogsFolder(parent: string = tmpdir(), create: typeof mkdirSync = mkdirSync): string {
    const name = Array.from({ length: Resources.npmCiLogsNameLength }, () => Resources.npmCiLogsNameCharacters.charAt(randomInt(Resources.npmCiLogsNameCharacters.length))).join("");
    const folder = path.join(parent, `${Resources.npmCiLogsPrefix}${name}`);
    try {
      create(folder, { mode: Resources.npmCiLogsMode });
    }
    catch (error) {
      const code: unknown = error instanceof Error && Resources.npmCiErrorCodeField in error ? error[Resources.npmCiErrorCodeField] : undefined;
      if (code !== Resources.npmCiLogsDeniedCode || !statSync(folder, { throwIfNoEntry: false })?.isDirectory())
        throw error;
    }
    return folder;
  }

  private static sleep(milliseconds: number): void {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
  }

  private static attempt(npm: string, commandArguments: readonly string[], root: string, deadline: BuildDeadline): NpmCiAttempt {
    const logs = NpmCi.createLogsFolder();
    const status = spawnSync(process.execPath, [npm, ...commandArguments], { cwd: root, stdio: Resources.buildStdio,
      env: { ...process.env, [Resources.npmCiLogsVariable]: logs }, timeout: deadline.remaining() }).status ?? Resources.failedExitCode;
    return new NpmCiAttempt(status, readdirSync(logs).sort().map(t => readFileSync(path.join(logs, t), "utf8")).join(Resources.lineEnd));
  }
}
