/**
 * @license
 * Copyright (c) Noldova.
 *
 * This source code is licensed under the license found in the
 * LICENSE file in the root directory of this source tree.
 */

import { type ChildProcessByStdio, spawn } from "node:child_process";
import { type EventEmitter, once } from "node:events";
import type { Readable, Writable } from "node:stream";
import { fileURLToPath } from "node:url";

import "@noldova/context.core";

import { BackupGuard } from "../../src/services/database/backup-guard.js";
import { TestStepFixture } from "./test-step.fixture.js";

export class BackupHolderFixture implements AsyncDisposable {
  public static readonly HELD: string = "held";

  private readonly child: ChildProcessByStdio<Writable, Readable, null>;

  public readonly outcome: string;

  private constructor(child: ChildProcessByStdio<Writable, Readable, null>, outcome: string) {
    this.child = child;
    this.outcome = outcome;
  }

  public static async startAsync(folder: string): Promise<BackupHolderFixture> {
    const child = spawn(process.execPath, [fileURLToPath(import.meta.url), folder], { stdio: ["pipe", "pipe", "inherit"], windowsHide: true });
    child.stdout.setEncoding("utf8");
    const end = (): boolean => child.kill("SIGKILL");
    process.once("exit", end);
    child.once("exit", () => process.off("exit", end));
    const reading = BackupHolderFixture.readReportAsync(child, child.stdout);
    return new BackupHolderFixture(child, await new TestStepFixture().runAsync("starting the process that holds the backup guard", () => reading));
  }

  public static readReportAsync(child: EventEmitter, output: Readable): Promise<string> {
    return new Promise((resolve, reject) => {
      let text = String.empty;
      output.on("data", (chunk: unknown) => {
        text += String(chunk);
        const end = text.indexOf("\n");
        if (end >= 0)
          resolve(text.slice(0, end).trim());
      });
      child.once("error", reject);
      child.once("close", (code: unknown) => resolve(String.isNullOrEmpty(text.trim()) ? `exited with ${String(code)}` : text.trim()));
    });
  }

  public static async runAsync(folder: string): Promise<void> {
    let guard: BackupGuard;
    try {
      guard = await BackupGuard.holdAsync(folder);
    }
    catch (error) {
      process.stdout.write(`${String(error)}\n`);
      return;
    }
    process.stdout.write(`${BackupHolderFixture.HELD}\n`);
    process.stdin.on("end", () => guard.release());
    process.stdin.resume();
  }

  public async killAsync(): Promise<void> {
    const exited = once(this.child, "exit");
    this.child.kill("SIGKILL");
    await exited;
  }

  public async [Symbol.asyncDispose](): Promise<void> {
    if (Object.isNull(this.child.exitCode) && Object.isNull(this.child.signalCode))
      await this.killAsync();
  }
}

if (import.meta.main)
  await BackupHolderFixture.runAsync(process.argv[2] ?? String.empty);
