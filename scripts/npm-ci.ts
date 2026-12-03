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

import { NpmCiAttempt } from "./npm-ci-attempt.ts";
import { Resources } from "./resources.ts";

export class NpmCi {
  public static run(npm: string, commandArguments: readonly string[], root: string, report: (text: string) => void,
    wait: (milliseconds: number) => void = NpmCi.sleep, now: () => number = Date.now): number {
    const start = now();
    let last = NpmCi.attempt(npm, commandArguments, root);
    for (const pause of Resources.npmCiRetryPauses) {
      if (last.status === Resources.successExitCode || !NpmCi.isStalledRead(last.log))
        return last.status;
      if (now() - start + pause > Resources.npmCiRetryLimit) {
        report(Resources.npmCiOutOfTime());
        return last.status;
      }
      report(Resources.npmCiDropped(last.log.split(/\r?\n/).filter(t => Resources.npmCiRequestPattern.test(t)).slice(-Resources.npmCiRequestLines), pause));
      wait(pause);
      last = NpmCi.attempt(npm, commandArguments, root);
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

  public static isStalledRead(log: string): boolean {
    return Resources.npmCiIdlePattern.test(log) || (Resources.npmCiErrorCodePattern.test(log) && Resources.npmCiReadPattern.test(log));
  }

  private static sleep(milliseconds: number): void {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, milliseconds);
  }

  private static attempt(npm: string, commandArguments: readonly string[], root: string): NpmCiAttempt {
    const logs = NpmCi.createLogsFolder();
    const status = spawnSync(process.execPath, [npm, ...commandArguments], { cwd: root, stdio: Resources.buildStdio,
      env: { ...process.env, [Resources.npmCiLogsVariable]: logs } }).status ?? Resources.failedExitCode;
    return new NpmCiAttempt(status, readdirSync(logs).sort().map(t => readFileSync(path.join(logs, t), "utf8")).join(Resources.lineEnd));
  }
}
