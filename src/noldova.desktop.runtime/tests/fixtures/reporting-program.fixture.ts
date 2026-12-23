/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import type { ChildProcessByStdio } from "node:child_process";
import { once } from "node:events";
import type { Readable, Writable } from "node:stream";

import "@noldova/context.core";

export class ReportingProgramFixture implements AsyncDisposable {
  private readonly child: ChildProcessByStdio<Writable | null, Readable, Readable>;
  private readonly closed: Promise<unknown[]>;
  private errors: string = String.empty;

  public output: string = String.empty;

  private constructor(child: ChildProcessByStdio<Writable | null, Readable, Readable>) {
    this.child = child;
    this.closed = once(child, "close");
    child.stderr.setEncoding("utf8").on("data", (t: string) => this.errors += t);
  }

  public get errorOutput(): string {
    return this.errors;
  }

  public static async followAsync(child: ChildProcessByStdio<Writable | null, Readable, Readable>): Promise<ReportingProgramFixture> {
    const program = new ReportingProgramFixture(child);
    const output = await Promise.race([once(child.stdout, "data").then(t => String(t[0]).trim()), program.closed.then(() => null)]);
    if (Object.isNull(output))
      throw new Error(`The program ended before it printed anything: ${program.describeEnd()}`);
    program.output = output;
    return program;
  }

  public static formatEnd(code: number | null, signal: NodeJS.Signals | null, errors: string): string {
    return `exit code ${String(code)}, signal ${String(signal)}, error output ${JSON.stringify(errors.trim())}.`;
  }

  public async waitForEndAsync(): Promise<void> {
    await this.closed;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    this.child.kill();
    await this.closed;
    if (this.child.signalCode !== "SIGTERM")
      throw new Error(`The program ended before the test stopped it: ${this.describeEnd()}`);
  }

  private describeEnd(): string {
    return ReportingProgramFixture.formatEnd(this.child.exitCode, this.child.signalCode, this.errors);
  }
}
