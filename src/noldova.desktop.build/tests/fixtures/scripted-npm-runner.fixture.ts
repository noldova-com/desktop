/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { writeFile } from "node:fs/promises";
import path from "node:path";

import { BuildException } from "../../src/exceptions/build.exception.js";
import { ProcessTimeoutException } from "../../src/exceptions/process-timeout.exception.js";
import { ProcessResult } from "../../src/models/processes/process-result.js";
import { ProcessRunner } from "../../src/services/processes/process-runner.js";

export type NpmAnswer = "never" | "unstarted" | "stalled" | "unresolved" | "failed" | "done";

export class ScriptedNpmRunnerFixture extends ProcessRunner {
  private readonly answers: readonly NpmAnswer[];

  public readonly calls: (readonly string[])[] = [];
  public readonly logFolders: string[] = [];

  public constructor(answers: readonly NpmAnswer[]) {
    super();
    this.answers = answers;
  }

  public override async captureAsync(command: string, commandArguments: readonly string[], directory: string, timeout: number, environment?: NodeJS.ProcessEnv): Promise<ProcessResult> {
    this.calls.push([...commandArguments, directory, String(timeout)]);
    const logs = environment?.["npm_config_logs_dir"] ?? "";
    this.logFolders.push(logs);
    const answer = this.answers[this.calls.length - 1] ?? "done";
    if (answer === "never")
      throw new ProcessTimeoutException(command, timeout);
    if (answer === "unstarted")
      throw new BuildException("npm could not start.");
    if (answer === "stalled") {
      await writeFile(path.join(logs, "debug-0.log"), "11 http fetch GET https://registry.npmjs.org/left-pad\r\n12 error code EIDLETIMEOUT\r\n");
      return new ProcessResult(1, "", "npm error code EIDLETIMEOUT");
    }
    if (answer === "unresolved") {
      await writeFile(path.join(logs, "debug-0.log"), "11 http fetch GET https://registry.npmjs.org/left-pad\r\n12 error code ENOTFOUND\r\n13 error syscall getaddrinfo\r\n14 error errno ENOTFOUND\r\n");
      return new ProcessResult(1, "", "npm error code ENOTFOUND");
    }
    if (answer === "failed")
      return new ProcessResult(1, "", "npm error code E404");
    return new ProcessResult(0, "added 1 package", "");
  }
}
