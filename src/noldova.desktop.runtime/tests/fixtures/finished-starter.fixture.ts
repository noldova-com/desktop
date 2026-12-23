/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";

import type { IProcessStarter } from "@noldova/desktop.runtime";

import { ReportingProgramFixture } from "./reporting-program.fixture.js";

export class FinishedStarterFixture implements IProcessStarter {
  private readonly child: ChildProcessWithoutNullStreams;
  private readonly program: ReportingProgramFixture;

  public readonly processIds: number[] = [];

  private constructor(child: ChildProcessWithoutNullStreams, program: ReportingProgramFixture) {
    this.child = child;
    this.program = program;
  }

  public static async prepareAsync(delay: number, reason: string): Promise<FinishedStarterFixture> {
    const script = `setTimeout(() => {
      process.stdin.on("end", () => { console.error(${JSON.stringify(reason)}); process.exit(1); }).resume();
      process.stdout.write("ready");
    }, ${String(delay)});`;
    const child = spawn(process.execPath, ["-e", script]);
    return new FinishedStarterFixture(child, await ReportingProgramFixture.followAsync(child));
  }

  public async startAsync(_executable: string, _launchArguments: readonly string[], _environment: NodeJS.ProcessEnv, errorFile: string): Promise<number> {
    this.child.stdin.end();
    await this.program.waitForEndAsync();
    await writeFile(errorFile, this.program.errorOutput, { flag: "a" });
    this.processIds.push(Number(this.child.pid));
    return Number(this.child.pid);
  }
}
