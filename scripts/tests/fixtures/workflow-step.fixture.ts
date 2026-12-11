/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { Readable, type Writable } from "node:stream";
import { text } from "node:stream/consumers";

import { WorkflowStepRun } from "./workflow-step-run.fixture.ts";

export class WorkflowStepFixture {
  private static readonly WORKFLOWS: string = path.resolve(import.meta.dirname, "..", "..", "..", ".github", "workflows");
  private static readonly RUN: string = "        run: |";
  private static readonly INDENT: string = " ".repeat(10);
  private static readonly BASH: string = process.platform === "win32" ? path.join(process.env["ProgramFiles"] ?? "C:\\Program Files", "Git", "bin", "bash.exe") : "/bin/bash";
  private static readonly TRACE_VARIABLE: string = "NOLDOVA_STEP_TRACE";
  private static readonly TRACING: string =
    "if ((BASH_VERSINFO[0] >= 5)); then exec 9>>\"$NOLDOVA_STEP_TRACE\"; BASH_XTRACEFD=9; PS4='+ $EPOCHREALTIME '; set -x; fi\n";
  private static readonly SLOW_MILLISECONDS: number = 5_000;

  public static readRun(workflow: string, step: string): string {
    const lines = readFileSync(path.join(WorkflowStepFixture.WORKFLOWS, workflow), "utf8").split(/\r?\n/);
    const start = lines.indexOf(WorkflowStepFixture.RUN, lines.indexOf(`      - name: ${step}`)) + 1;
    const end = lines.findIndex((t, index) => index >= start && t.length > 0 && !t.startsWith(WorkflowStepFixture.INDENT));
    return lines.slice(start, end).map(t => t.slice(WorkflowStepFixture.INDENT.length)).join("\n");
  }

  public static async runAsync(script: string, folder: string, bin: string, environment: Readonly<Record<string, string>>,
    isPathKept: boolean = true): Promise<WorkflowStepRun> {
    const step = path.join(folder, "step.sh");
    await writeFile(step, `${WorkflowStepFixture.TRACING}${script}`);
    const pathKey = Object.keys(process.env).find(t => t.toUpperCase() === "PATH") ?? "PATH";
    const searched = isPathKept ? `${bin}${path.delimiter}${process.env[pathKey] ?? ""}` : bin;
    const traces = await mkdtemp(path.join(os.tmpdir(), "workflow-step-trace-"));
    try {
      const trace = path.join(traces, "trace.txt");
      await writeFile(trace, "");
      const started = performance.now();
      const child = spawn(WorkflowStepFixture.BASH, ["--noprofile", "--norc", "-eo", "pipefail", step], { cwd: folder, stdio: ["ignore", "pipe", "pipe"],
        env: { ...process.env, [pathKey]: searched, RUNNER_TEMP: folder, [WorkflowStepFixture.TRACE_VARIABLE]: trace, ...environment } });
      const reading = Promise.all([WorkflowStepFixture.readAsync(child.stdout), WorkflowStepFixture.readAsync(child.stderr)]);
      const [status] = await once(child, "close");
      const [output, errors] = await reading;
      const run = new WorkflowStepRun(typeof status === "number" ? status : null, output, errors, await readFile(trace, "utf8"), performance.now() - started);
      if (run.milliseconds >= WorkflowStepFixture.SLOW_MILLISECONDS)
        process.stderr.write(run.describe(step));
      return run;
    }
    finally {
      await rm(traces, { recursive: true, force: true });
    }
  }

  private static async readAsync(stream: Readable | Writable | null): Promise<string> {
    return stream instanceof Readable ? await text(stream) : "";
  }
}
