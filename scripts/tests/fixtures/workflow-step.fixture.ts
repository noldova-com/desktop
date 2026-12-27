/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { readFileSync } from "node:fs";
import path from "node:path";

import { WorkflowShellFixture } from "./workflow-shell.fixture.ts";
import type { WorkflowStepRun } from "./workflow-step-run.fixture.ts";

export class WorkflowStepFixture {
  private static readonly WORKFLOWS: string = path.resolve(import.meta.dirname, "..", "..", "..", ".github", "workflows");
  private static readonly RUN: string = "        run: |";
  private static readonly INDENT: string = " ".repeat(10);

  public static readRun(workflow: string, step: string): string {
    const lines = readFileSync(path.join(WorkflowStepFixture.WORKFLOWS, workflow), "utf8").split(/\r?\n/);
    const start = lines.indexOf(WorkflowStepFixture.RUN, lines.indexOf(`      - name: ${step}`)) + 1;
    const end = lines.findIndex((t, index) => index >= start && t.length > 0 && !t.startsWith(WorkflowStepFixture.INDENT));
    return lines.slice(start, end).map(t => t.slice(WorkflowStepFixture.INDENT.length)).join("\n");
  }

  public static async runAsync(script: string, folder: string, bin: string, environment: Readonly<Record<string, string>>):
    Promise<WorkflowStepRun> {
    await using shell = await WorkflowShellFixture.startAsync();
    return await shell.runAsync(script, folder, bin, environment);
  }
}
