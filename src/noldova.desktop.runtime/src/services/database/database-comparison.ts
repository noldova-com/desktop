/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { text } from "node:stream/consumers";

import "@noldova/context.core";

import { RuntimeException } from "../../exceptions/runtime.exception.js";
import { Resources } from "../../resources.js";

export class DatabaseComparison {
  public static async areSameAsync(database: string, copy: string, report: () => void): Promise<boolean> {
    const script = [Resources.nodeEvaluateArgument, Resources.databaseComparisonScript, database, copy, Resources.copiedHeaderBytes.join()];
    const child = spawn(process.execPath, script, {
      env: { ...process.env, [Resources.runAsNodeVariable]: Resources.runAsNodeValue },
      stdio: [Resources.ignoredOutput, Resources.pipedOutput, Resources.pipedOutput],
      windowsHide: true
    });
    const { promise, resolve, reject } = Promise.withResolvers<number | null>();
    child.once(Resources.errorEvent, reject);
    child.once(Resources.closeEvent, resolve);
    const errors = text(child.stderr);
    const failures: unknown[] = [];
    let answer = String.empty;
    child.stdout.on(Resources.dataEvent, (chunk: Buffer) => {
      answer = chunk.toString(Resources.utf8Encoding).slice(-1);
      try {
        report();
      }
      catch (error) {
        failures.push(error);
        child.kill();
      }
    });
    const exitCode = await promise;
    if (failures.length > 0)
      throw failures[0];
    if (exitCode !== 0)
      throw new RuntimeException(Resources.formatComparisonUnfinished((await errors).trim()));
    return answer === Resources.sameContentAnswer;
  }
}
