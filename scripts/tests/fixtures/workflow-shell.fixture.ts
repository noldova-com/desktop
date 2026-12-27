/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn, type ChildProcessByStdio } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { Readable, Writable } from "node:stream";

import { StepCommandsFixture } from "./step-commands.fixture.ts";
import { WorkflowStepRun } from "./workflow-step-run.fixture.ts";

export class WorkflowShellFixture implements AsyncDisposable {
  private static readonly BASH: string = process.platform === "win32" ? path.join(process.env["ProgramFiles"] ?? "C:\\Program Files", "Git", "bin", "bash.exe") : "/bin/bash";
  private static readonly READY: string = "ready\n";
  private static readonly WAITING: string = "echo ready; IFS= read -r step; exec < /dev/null; . \"$step\"";
  private static readonly TRACE_VARIABLE: string = "NOLDOVA_STEP_TRACE";
  private static readonly TRACING: string =
    "if ((BASH_VERSINFO[0] >= 5)); then exec 9>>\"$NOLDOVA_STEP_TRACE\"; BASH_XTRACEFD=9; PS4='+ $EPOCHREALTIME '; set -x; fi";
  private static readonly SLOW_MILLISECONDS: number = 5_000;

  private readonly child: ChildProcessByStdio<Writable, Readable, Readable>;
  private readonly closed: Promise<unknown[]>;
  private output: string;
  private errors: string;

  private constructor() {
    this.child = spawn(WorkflowShellFixture.BASH, ["--noprofile", "--norc", "-eo", "pipefail", "-c", WorkflowShellFixture.WAITING], { stdio: ["pipe", "pipe", "pipe"] });
    this.closed = once(this.child, "close");
    this.output = "";
    this.errors = "";
    this.child.stdout.setEncoding("utf8").on("data", (t: string) => this.output += t);
    this.child.stderr.setEncoding("utf8").on("data", (t: string) => this.errors += t);
  }

  public static async startAsync(): Promise<WorkflowShellFixture> {
    const shell = new WorkflowShellFixture();
    await Promise.race([once(shell.child.stdout, "data"), shell.closed]);
    if (shell.output !== WorkflowShellFixture.READY)
      throw new Error(`Bash didn't start: ${shell.output}${shell.errors}`);
    return shell;
  }

  public async runAsync(script: string, folder: string, bin: string, environment: Readonly<Record<string, string>>): Promise<WorkflowStepRun> {
    const step = path.join(folder, "step.sh");
    const traces = await mkdtemp(path.join(os.tmpdir(), "workflow-step-trace-"));
    try {
      const trace = path.join(traces, "trace.txt");
      await writeFile(trace, "");
      const variables = Object.entries({ RUNNER_TEMP: folder, [WorkflowShellFixture.TRACE_VARIABLE]: trace, ...environment });
      await writeFile(step, [
        ...variables.map(([name, value]) => `export ${name}=${StepCommandsFixture.quote(value)}`),
        `PATH=${StepCommandsFixture.quote(WorkflowShellFixture.toSearched(bin))}:$PATH`,
        `cd ${StepCommandsFixture.quote(StepCommandsFixture.toShell(folder))}`,
        "if [ -n \"${BASH_ENV:-}\" ]; then . \"$BASH_ENV\"; fi",
        WorkflowShellFixture.TRACING,
        script
      ].join("\n"));
      const started = performance.now();
      this.child.stdin.end(`${StepCommandsFixture.toShell(step)}\n`);
      const [status] = await this.closed;
      const run = new WorkflowStepRun(typeof status === "number" ? status : null, this.output.slice(WorkflowShellFixture.READY.length), this.errors,
        await readFile(trace, "utf8"), performance.now() - started);
      if (run.milliseconds >= WorkflowShellFixture.SLOW_MILLISECONDS)
        process.stderr.write(run.describe(step));
      return run;
    }
    finally {
      await rm(traces, { recursive: true, force: true });
    }
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    this.child.stdin.end();
    await this.closed;
  }

  private static toSearched(folder: string): string {
    return StepCommandsFixture.toShell(folder).replace(/^([A-Za-z]):/, (_, drive: string) => `/${drive.toLowerCase()}`);
  }
}
