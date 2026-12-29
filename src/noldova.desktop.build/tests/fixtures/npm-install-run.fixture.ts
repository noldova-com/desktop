/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ProcessResult } from "../../src/models/processes/process-result.js";
import type { ScriptedNpmRunnerFixture } from "./scripted-npm-runner.fixture.js";

export class NpmInstallRunFixture {
  public readonly runner: ScriptedNpmRunnerFixture;
  public readonly output: string;
  public readonly result: ProcessResult;
  public readonly keptLogs: readonly boolean[];

  public constructor(runner: ScriptedNpmRunnerFixture, output: string, result: ProcessResult, keptLogs: readonly boolean[] = []) {
    this.runner = runner;
    this.output = output;
    this.result = result;
    this.keptLogs = keptLogs;
  }
}
